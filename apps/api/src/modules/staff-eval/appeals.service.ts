import {
  APPEAL_REPLY_DAYS,
  APPEAL_SEND_DAYS,
  appealTargetLabel,
  workingDaysDeadline,
  type MyStaffEvalAppealsDto,
  type Paged,
  type StaffEvalAppealCreateInput,
  type StaffEvalAppealDto,
  type StaffEvalAppealResolveInput,
  type StaffEvalAppealTarget
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import {
  forbidden,
  invalidStatus,
  isRetryableConflict,
  isUniqueViolation,
  lockEvaluations,
  type Db
} from './common'
import { reopenApproved } from './evaluations.service'
import { lockPeriod, undecideSummary } from './summary-store'

type Deps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }

const include = {
  evaluation: { select: { id: true, month: true } },
  summary: { select: { id: true, periodKey: true } }
} satisfies Prisma.StaffEvalAppealInclude
type AppealRow = Prisma.StaffEvalAppealGetPayload<{ include: typeof include }>

/** Lý do ghi ở phiếu và nhật ký xếp loại; nội dung trả lời chỉ nằm ở `StaffEvalAppeal.reply`. */
const REOPEN_REASON = 'Mở lại theo kiến nghị được chấp nhận'

const DAY_MS = 86_400_000
/** Hạn gửi tối đa 5 ngày làm việc ≈ 9 ngày lịch; lấy rộng để tìm kết quả còn có thể kiến nghị. */
const SEND_LOOKBACK_MS = 14 * DAY_MS

const notFoundTarget = () => new HttpError(404, 'not_found', 'Không tìm thấy kết quả để kiến nghị')
const appealClosed = () =>
  new HttpError(409, 'appeal_closed', 'Đã quá hạn gửi kiến nghị về kết quả này')
const appealExists = () =>
  new HttpError(409, 'appeal_exists', 'Bạn đã gửi kiến nghị về kết quả này')

export function targetOf(a: AppealRow): StaffEvalAppealTarget {
  return a.evaluation
    ? { kind: 'EVALUATION', evaluationId: a.evaluation.id, month: a.evaluation.month }
    : { kind: 'SUMMARY', summaryId: a.summary!.id, period: a.summary!.periodKey }
}

export function appealDto(a: AppealRow, now: Date): StaffEvalAppealDto {
  return {
    id: a.id,
    target: targetOf(a),
    userId: a.userId,
    fullName: a.fullName,
    departmentName: a.departmentName,
    content: a.content,
    createdAt: a.createdAt.toISOString(),
    dueAt: a.dueAt.toISOString(),
    overdue: a.status === 'OPEN' && now.getTime() >= a.dueAt.getTime(),
    status: a.status,
    reply: a.reply,
    resolvedByName: a.resolvedByName,
    resolvedAt: a.resolvedAt?.toISOString() ?? null
  }
}

const resolvedUrl = (t: StaffEvalAppealTarget): string =>
  t.kind === 'EVALUATION'
    ? `/danh-gia/phieu-cua-toi?thang=${t.month}`
    : `/danh-gia/ca-nam?nam=${t.period.slice(0, 4)}`

export function createAppealsService(deps: Deps) {
  const { prisma, clock, notifier } = deps

  async function principalIds(db: Db): Promise<string[]> {
    const rows = await db.user.findMany({
      where: { role: 'PRINCIPAL', status: 'ACTIVE', deletedAt: null, lockedAt: null },
      select: { id: true }
    })
    return rows.map((r) => r.id)
  }

  // ---------- Chủ kết quả ----------

  async function mine(user: AuthUser): Promise<MyStaffEvalAppealsDto> {
    const now = clock.now()
    const since = new Date(now.getTime() - SEND_LOOKBACK_MS)
    const [rows, evals, sums] = await Promise.all([
      prisma.staffEvalAppeal.findMany({
        where: { userId: user.id },
        include,
        orderBy: { createdAt: 'desc' },
        take: 200
      }),
      prisma.staffEvaluation.findMany({
        where: { userId: user.id, status: 'APPROVED', approvedAt: { gt: since } },
        select: { id: true, month: true, approvedAt: true }
      }),
      prisma.staffEvalSummary.findMany({
        where: { userId: user.id, finalRank: { not: null }, decidedAt: { gt: since } },
        select: { id: true, periodKey: true, decidedAt: true }
      })
    ])
    const open: MyStaffEvalAppealsDto['open'] = []
    const consider = (target: StaffEvalAppealTarget, published: Date | null, sent: boolean[]) => {
      if (!published || sent.some(Boolean)) return
      const deadline = workingDaysDeadline(published, APPEAL_SEND_DAYS)
      if (deadline.getTime() > now.getTime())
        open.push({ target, deadline: deadline.toISOString() })
    }
    for (const e of evals) {
      consider(
        { kind: 'EVALUATION', evaluationId: e.id, month: e.month },
        e.approvedAt,
        rows
          .filter((a) => a.evaluation?.id === e.id)
          .map((a) => a.status === 'OPEN' || a.createdAt.getTime() >= e.approvedAt!.getTime())
      )
    }
    for (const s of sums) {
      consider(
        { kind: 'SUMMARY', summaryId: s.id, period: s.periodKey },
        s.decidedAt,
        rows
          .filter((a) => a.summary?.id === s.id)
          .map((a) => a.status === 'OPEN' || a.createdAt.getTime() >= s.decidedAt!.getTime())
      )
    }
    return { items: rows.map((a) => appealDto(a, now)), open }
  }

  async function create(
    user: AuthUser,
    input: StaffEvalAppealCreateInput
  ): Promise<StaffEvalAppealDto> {
    const now = clock.now()
    const t = input.target
    let id: string
    try {
      id = await prisma.$transaction(async (tx) => {
        // Khóa dòng đối tượng: hai lần gửi đồng thời chạy lần lượt (chỉ mục OPEN là lớp chặn cuối).
        let owner: string | null
        let published: Date | null
        let fullName: string
        let departmentName: string | null
        if (t.kind === 'EVALUATION') {
          await lockEvaluations(tx, [t.evaluationId])
          const ev = await tx.staffEvaluation.findUnique({ where: { id: t.evaluationId } })
          if (!ev) throw notFoundTarget()
          if (ev.userId !== user.id) throw forbidden()
          if (ev.status !== 'APPROVED') throw invalidStatus('Phiếu chưa được duyệt')
          owner = ev.userId
          published = ev.approvedAt
          fullName = ev.fullName
          departmentName = ev.departmentName
        } else {
          await tx.$queryRaw`SELECT id FROM "StaffEvalSummary" WHERE id = ${t.summaryId}::uuid FOR UPDATE`
          const s = await tx.staffEvalSummary.findUnique({ where: { id: t.summaryId } })
          if (!s) throw notFoundTarget()
          if (s.userId !== user.id) throw forbidden()
          if (s.finalRank === null) throw invalidStatus('Kết quả xếp loại chưa được chốt')
          owner = s.userId
          published = s.decidedAt
          fullName = s.fullName
          departmentName = s.departmentName
        }
        if (!published) throw invalidStatus('Kết quả chưa được công bố')
        if (now.getTime() >= workingDaysDeadline(published, APPEAL_SEND_DAYS).getTime())
          throw appealClosed()
        const dup = await tx.staffEvalAppeal.findFirst({
          where:
            t.kind === 'EVALUATION'
              ? { evaluationId: t.evaluationId, createdAt: { gte: published } }
              : { summaryId: t.summaryId, createdAt: { gte: published } },
          select: { id: true }
        })
        if (dup) throw appealExists()
        const row = await tx.staffEvalAppeal.create({
          data: {
            evaluationId: t.kind === 'EVALUATION' ? t.evaluationId : null,
            summaryId: t.kind === 'SUMMARY' ? t.summaryId : null,
            userId: owner,
            fullName,
            departmentName,
            content: input.content,
            createdAt: now,
            dueAt: workingDaysDeadline(now, APPEAL_REPLY_DAYS)
          },
          select: { id: true }
        })
        return row.id
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw appealExists()
      if (isRetryableConflict(err))
        throw new HttpError(409, 'conflict', 'Có thao tác khác đang xử lý, hãy thử lại')
      throw err
    }
    const row = await prisma.staffEvalAppeal.findUniqueOrThrow({ where: { id }, include })
    await notifier.notify(await principalIds(prisma), {
      type: 'staff_eval_appeal_new',
      appealId: row.id,
      personName: row.fullName
    })
    return appealDto(row, now)
  }

  // ---------- Hiệu trưởng ----------

  async function list(q: {
    status: 'OPEN' | 'ALL'
    page: number
    pageSize: number
  }): Promise<Paged<StaffEvalAppealDto>> {
    const now = clock.now()
    const skip = (q.page - 1) * q.pageSize
    const [openCount, doneCount] = await Promise.all([
      prisma.staffEvalAppeal.count({ where: { status: 'OPEN' } }),
      q.status === 'ALL'
        ? prisma.staffEvalAppeal.count({ where: { status: { not: 'OPEN' } } })
        : Promise.resolve(0)
    ])
    const openRows =
      skip < openCount
        ? await prisma.staffEvalAppeal.findMany({
            where: { status: 'OPEN' },
            include,
            orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
            skip,
            take: q.pageSize
          })
        : []
    const rest = q.pageSize - openRows.length
    const doneRows =
      q.status === 'ALL' && rest > 0
        ? await prisma.staffEvalAppeal.findMany({
            where: { status: { not: 'OPEN' } },
            include,
            orderBy: [{ resolvedAt: 'desc' }, { id: 'asc' }],
            skip: Math.max(0, skip - openCount),
            take: rest
          })
        : []
    return {
      items: [...openRows, ...doneRows].map((a) => appealDto(a, now)),
      total: openCount + doneCount
    }
  }

  async function resolve(
    user: AuthUser,
    id: string,
    input: StaffEvalAppealResolveInput
  ): Promise<StaffEvalAppealDto> {
    const first = await prisma.staffEvalAppeal.findUnique({ where: { id }, include })
    if (!first) throw new HttpError(404, 'not_found', 'Không tìm thấy kiến nghị')
    if (first.userId === user.id) throw forbidden()
    const now = clock.now()
    try {
      await prisma.$transaction(async (tx) => {
        // Thứ tự khóa: kỳ / phiếu trước, kiến nghị sau (giống chốt và mở lại).
        if (input.accepted) {
          if (first.summary) await lockPeriod(tx, first.summary.periodKey)
          if (first.evaluation) await lockEvaluations(tx, [first.evaluation.id])
        }
        const { count } = await tx.staffEvalAppeal.updateMany({
          where: { id, status: 'OPEN' },
          data: {
            status: input.accepted ? 'ACCEPTED' : 'REJECTED',
            reply: input.reply,
            resolvedById: user.id,
            resolvedByName: user.fullName,
            resolvedAt: now
          }
        })
        if (count !== 1) throw invalidStatus('Kiến nghị đã được trả lời')
        if (!input.accepted) return
        const reason = REOPEN_REASON
        if (first.evaluation) {
          const ev = await tx.staffEvaluation.findUnique({
            where: { id: first.evaluation.id },
            select: { id: true, status: true, stages: { select: { stage: true } } }
          })
          if (ev?.status === 'APPROVED') {
            const r = await reopenApproved(tx, ev, reason)
            await tx.staffEvaluation.update({
              where: { id: ev.id },
              data: { ...r.patch, revision: { increment: 1 } }
            })
            await tx.staffEvalEvent.createMany({
              data: (r.events ?? []).map((e) => ({
                evaluationId: ev.id,
                actorId: user.id,
                actorName: user.fullName,
                action: e.action,
                note: e.note ?? null,
                at: now
              }))
            })
          }
        } else if (first.summary) {
          await undecideSummary(tx, {
            summaryId: first.summary.id,
            actor: { id: user.id, fullName: user.fullName },
            reason,
            now
          })
        }
      })
    } catch (err) {
      if (isRetryableConflict(err)) throw invalidStatus('Kiến nghị vừa được cập nhật, hãy tải lại')
      throw err
    }
    const row = await prisma.staffEvalAppeal.findUniqueOrThrow({ where: { id }, include })
    const target = targetOf(row)
    if (row.userId)
      await notifier.notify([row.userId], {
        type: 'staff_eval_appeal_resolved',
        appealId: row.id,
        targetLabel: appealTargetLabel(target),
        url: resolvedUrl(target)
      })
    return appealDto(row, now)
  }

  return { mine, create, list, resolve }
}
