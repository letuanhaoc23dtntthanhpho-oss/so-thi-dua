import {
  ALL_STAFF_SCOPE,
  averageOf,
  decideReasonRequired,
  failedMonths,
  periodScoreRank,
  type FailedMonths,
  type SuggestInput,
  isYearPeriod,
  monthsOf,
  quotaScopes,
  rankAbove,
  rankOrder,
  Role,
  round2,
  STAFF_EVAL_RANK_LABEL,
  staffEvalRank,
  suggestRanks,
  vnMonthKey,
  type PeriodSettingDto,
  type StaffEvalRank,
  type StaffEvalSummariesDto,
  type StaffEvalSummaryRowDto,
  type StaffEvalTotals,
  type StaffEvalYearDto,
  type Suggestion,
  type SummaryDecision,
  type SummaryDecideInput,
  type SummaryMonth
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import {
  actorOf,
  canReviewAny,
  loadDepartments,
  relationOf,
  type Actor,
  type DeptMap
} from './access'
import {
  conflict,
  forbidden,
  invalidStatus,
  isRetryableConflict,
  lockEvaluations,
  LONG_TX,
  num,
  type Db
} from './common'
import { lockPeriod, undecideSummary } from './summary-store'

const OTHER_GROUP = 'Khác'
const GOOD_ORDER = rankOrder('GOOD')

type EvalRow = Prisma.StaffEvaluationGetPayload<{
  include: { stages: { select: { stage: true; totals: true } }; user: { select: { role: true } } }
}>
type SummaryRow = Prisma.StaffEvalSummaryGetPayload<object>

/** Một người trong một kỳ (dữ liệu đã tính, chưa lọc theo người xem). */
export type Person = {
  key: string
  userId: string | null
  role: Role | null
  fullName: string
  departmentId: string | null
  departmentName: string | null
  positionName: string | null
  quotaGroup: string
  months: SummaryMonth[]
  average: number | null
  monthCount: number
  hasPending: boolean
  failed: FailedMonths
  summary: SummaryRow | null
}

type Loaded = {
  period: string
  people: Person[]
  setting: PeriodSettingDto
  depts: DeptMap
}

const totalsOf = (s: { totals: Prisma.JsonValue } | undefined) =>
  s ? (s.totals as unknown as StaffEvalTotals) : null

function monthOf(month: string, e: EvalRow | undefined, role: Role | null): SummaryMonth {
  const none = (state: SummaryMonth['state']): SummaryMonth => ({
    month,
    state,
    total: null,
    rank: null
  })
  if (!e) return none('NONE')
  if (e.excludedReason !== null) return none('EXCLUDED')
  // Tháng đã duyệt có điểm chốt (FINAL) thì luôn dùng, bất kể vai trò hiện tại.
  const fin = e.status === 'APPROVED' ? totalsOf(e.stages.find((s) => s.stage === 'FINAL')) : null
  if (fin && fin.total !== null) {
    const total = num(fin.total)
    return {
      month,
      state: 'APPROVED',
      total,
      rank: fin.rank ?? staffEvalRank(total, e.forcedFailReason !== null)
    }
  }
  if (role === Role.PRINCIPAL && e.status !== 'DRAFT' && e.status !== 'APPROVED') {
    // Cấp trên của Hiệu trưởng xếp loại ngoài hệ thống: dùng điểm tự chấm khi đã nộp, chưa duyệt.
    const t = totalsOf(e.stages.find((s) => s.stage === 'SELF'))
    if (t && t.total !== null)
      return {
        month,
        state: 'SELF_ONLY',
        total: num(t.total),
        rank: t.rank ?? staffEvalRank(num(t.total))
      }
  }
  return none('PENDING')
}

function personFrom(
  base: { userId: string; fullName: string; role: Role | null },
  evals: EvalRow[],
  summary: SummaryRow | null,
  months: string[],
  groupOf: (positionId: string | null) => string
): Person {
  const byMonth = new Map(evals.map((e) => [e.month, e]))
  const latest = [...evals].sort((a, b) => b.month.localeCompare(a.month))[0]
  const ms = months.map((m) => monthOf(m, byMonth.get(m), base.role))
  const { average, count } = averageOf(ms.map((m) => m.total))
  const snap = summary?.finalRank != null ? summary : null
  return {
    key: base.userId,
    userId: base.userId,
    role: base.role,
    fullName: snap?.fullName ?? latest?.fullName ?? base.fullName,
    departmentId: snap ? snap.departmentId : (latest?.departmentId ?? null),
    departmentName: snap ? snap.departmentName : (latest?.departmentName ?? null),
    positionName: snap ? snap.positionName : (latest?.positionName ?? null),
    quotaGroup: snap ? snap.quotaGroup : groupOf(latest?.positionId ?? null),
    months: ms,
    average,
    monthCount: count,
    hasPending: ms.some((m) => m.state === 'PENDING'),
    failed: failedMonths(ms),
    summary
  }
}

async function loadGroups(db: Db): Promise<(positionId: string | null) => string> {
  const rows = await db.jobPosition.findMany({ select: { id: true, quotaGroup: true } })
  const m = new Map(rows.map((r) => [r.id, r.quotaGroup]))
  return (id) => (id ? (m.get(id) ?? OTHER_GROUP) : OTHER_GROUP)
}

export async function loadSetting(db: Db, period: string): Promise<PeriodSettingDto> {
  const row = await db.staffEvalPeriod.findUnique({ where: { periodKey: period } })
  return {
    quotaPct: row?.quotaPct ?? 20,
    quotaNote: row?.quotaNote ?? null,
    schoolRank: row?.schoolRank ?? null
  }
}

/** Mọi người của kỳ (kể cả Hiệu trưởng, để người gọi tự lọc) cùng dòng đã chốt của tài khoản bị xóa hẳn. */
export async function loadPeriod(db: Db, period: string): Promise<Loaded> {
  const months = monthsOf(period)
  const [evals, summaries, setting, groupOf, depts] = await Promise.all([
    db.staffEvaluation.findMany({
      where: { month: { in: months }, userId: { not: null } },
      include: {
        stages: { select: { stage: true, totals: true } },
        user: { select: { role: true } }
      }
    }),
    db.staffEvalSummary.findMany({ where: { periodKey: period } }),
    loadSetting(db, period),
    loadGroups(db),
    loadDepartments(db)
  ])
  const byUser = new Map<string, EvalRow[]>()
  for (const e of evals) byUser.set(e.userId!, [...(byUser.get(e.userId!) ?? []), e])
  const summaryOf = new Map(summaries.filter((s) => s.userId).map((s) => [s.userId!, s]))
  const people: Person[] = []
  for (const [userId, es] of byUser) {
    people.push(
      personFrom(
        { userId, fullName: es[0]!.fullName, role: es[0]!.user?.role ?? null },
        es,
        summaryOf.get(userId) ?? null,
        months,
        groupOf
      )
    )
  }
  for (const s of summaries) {
    if (s.userId !== null || s.finalRank === null) continue
    const ms = (s.months as unknown as SummaryMonth[]) ?? []
    const average = s.average === null ? null : num(s.average)
    people.push({
      key: `s:${s.id}`,
      userId: null,
      role: null,
      fullName: s.fullName,
      departmentId: s.departmentId,
      departmentName: s.departmentName,
      positionName: s.positionName,
      quotaGroup: s.quotaGroup,
      months: ms,
      average,
      monthCount: s.monthCount,
      hasPending: false,
      failed: failedMonths(ms),
      summary: s
    })
  }
  return { period, people, setting, depts }
}

/** Hiệu trưởng không có dòng trong bảng, trừ người vừa lên Hiệu trưởng đã có kết quả chốt. */
const inTable = (p: Person) => p.role !== Role.PRINCIPAL || p.summary?.finalRank != null

/** Tháng không đánh giá và tháng không có phiếu coi như nhau khi so sánh. */
const monthSig = (m: SummaryMonth) =>
  `${m.state === 'NONE' ? 'EXCLUDED' : m.state}|${m.total === null ? '' : round2(m.total)}|${m.rank ?? ''}`

function monthsOutdated(current: SummaryMonth[], snapshot: unknown): boolean {
  const snap = Array.isArray(snapshot) ? (snapshot as SummaryMonth[]) : []
  if (snap.length !== current.length) return true
  return current.some((m, i) => monthSig(m) !== monthSig(snap[i]!))
}

function decisionOf(p: Person): SummaryDecision | null {
  const s = p.summary
  if (!s || s.finalRank === null || s.average === null) return null
  const snapshot = num(s.average)
  return {
    rank: s.finalRank,
    reason: s.finalReason,
    average: snapshot,
    decidedByName: s.decidedByName ?? '',
    decidedAt: (s.decidedAt ?? s.updatedAt).toISOString(),
    // So từng tháng (trạng thái, điểm, mức) với bản chụp lúc chốt.
    outdated: p.userId !== null && monthsOutdated(p.months, s.months)
  }
}

const scoreRankOf = (p: Person): StaffEvalRank | null =>
  p.average === null ? null : periodScoreRank(p.average, p.failed)

/** Mức xét điều kiện người đứng đầu: đang gửi ?? đã chốt ?? (có tháng không hoàn thành: chưa đạt) ?? theo điểm. */
function effectiveRank(p: Person, overrides: ReadonlyMap<string, StaffEvalRank>) {
  return (
    overrides.get(p.key) ??
    p.summary?.finalRank ??
    (p.failed !== 'NONE' ? ('FAILED' as const) : scoreRankOf(p))
  )
}

/** Gợi ý trên toàn trường (không theo bộ lọc tổ), chỉ người có điểm. */
function suggestAll(
  table: Person[],
  depts: DeptMap,
  pct: number,
  overrides: ReadonlyMap<string, StaffEvalRank> = new Map()
): Map<string, Suggestion> {
  const scored = table.filter((p) => p.average !== null)
  const headOf = (p: Person): SuggestInput['head'] => {
    if (p.role !== Role.VICE_PRINCIPAL) return 'OK'
    const subs = table.filter(
      (q) =>
        q.role !== Role.PRINCIPAL &&
        q.role !== Role.VICE_PRINCIPAL &&
        q.departmentId !== null &&
        depts.get(q.departmentId)?.overseerId === p.userId
    )
    const low = subs.some((q) => {
      if (q.average === null) return false
      const r = effectiveRank(q, overrides)
      return r === null || rankOrder(r) > GOOD_ORDER
    })
    if (low) return 'LOW'
    return subs.some((q) => q.hasPending) ? 'PENDING' : 'OK'
  }
  return suggestRanks(
    scored.map((p) => ({
      key: p.key,
      average: p.average!,
      group: p.quotaGroup,
      head: headOf(p),
      failed: p.failed
    })),
    pct
  )
}

const closableAt = (period: string, now: Date) => monthsOf(period).at(-1)! <= vnMonthKey(now)

const names = (ps: { fullName: string }[]) => ps.map((p) => p.fullName)
const failWith = (
  status: number,
  code: string,
  message: string,
  who: string[],
  extra: Record<string, unknown> = {}
) => new HttpError(status, code, message, { names: who, ...extra })

export function createSummariesService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}) {
  const { prisma, clock, notifier } = deps

  const subjectOf = (p: Person) => ({ userId: p.userId, role: p.role, deptId: p.departmentId })

  // ---------- Bảng xếp loại ----------

  async function list(
    user: AuthUser,
    canConfig: boolean,
    q: { period: string; departmentId?: string }
  ): Promise<StaffEvalSummariesDto> {
    const actor = actorOf(user, canConfig)
    const loaded = await loadPeriod(prisma, q.period)
    const { depts, setting } = loaded
    if (!canReviewAny(actor, depts)) throw forbidden()
    const principal = actor.role === Role.PRINCIPAL
    const table = loaded.people.filter(inTable)
    const suggestions = principal
      ? suggestAll(table, depts, setting.quotaPct)
      : new Map<string, Suggestion>()

    // Điểm cao lên trước để chọn xuất sắc; bằng điểm thì theo tên (không có thì thứ tự đổi sau mỗi lần ghi).
    const byScore = [...table].sort(
      (a, b) =>
        (b.average ?? -1) - (a.average ?? -1) ||
        a.fullName.localeCompare(b.fullName, 'vi') ||
        a.key.localeCompare(b.key)
    )
    const rows: StaffEvalSummaryRowDto[] = byScore
      .filter(
        (p) =>
          (relationOf(actor, subjectOf(p), depts) === 'CHAIN' ||
            // Người lên Hiệu trưởng đã có kết quả chốt: Hiệu trưởng vẫn thấy dòng.
            (principal && p.role === Role.PRINCIPAL)) &&
          (q.departmentId === undefined || p.departmentId === q.departmentId)
      )
      .map((p) => ({
        key: p.key,
        userId: p.userId,
        fullName: p.fullName,
        departmentId: p.departmentId,
        departmentName: p.departmentName,
        positionName: p.positionName,
        quotaGroup: p.quotaGroup,
        months: p.months,
        average: p.average,
        monthCount: p.monthCount,
        scoreRank: scoreRankOf(p),
        suggestion: principal ? (suggestions.get(p.key) ?? null) : null,
        selfRank: p.summary?.selfRank ?? null,
        decision: decisionOf(p),
        canDecide:
          principal &&
          p.userId !== null &&
          p.summary?.finalRank == null &&
          p.average !== null &&
          !p.hasPending
      }))

    const scopes = principal
      ? quotaScopes(
          table
            .filter((p) => p.average !== null)
            .map((p) => ({
              group: p.quotaGroup,
              rank: p.summary?.finalRank ?? suggestions.get(p.key)?.rank ?? scoreRankOf(p)!
            })),
          setting.quotaPct
        )
      : []

    return {
      period: q.period,
      months: monthsOf(q.period),
      departments: [...depts.values()]
        .filter(
          (d) =>
            canConfig ||
            principal ||
            d.leadId === actor.id ||
            (d.overseerId === actor.id && actor.role === Role.VICE_PRINCIPAL)
        )
        .map((d) => ({ id: d.id, name: d.name })),
      closable: closableAt(q.period, clock.now()),
      setting,
      rows,
      scopes
    }
  }

  // ---------- Bảng năm của một người ----------

  async function yearView(db: Db, userId: string, year: string, self: boolean) {
    const months = monthsOf(year)
    const periods = [year, ...[1, 2, 3, 4].map((n) => `${year}-Q${n}`)]
    const [evals, account, summaries, setting, groupOf] = await Promise.all([
      db.staffEvaluation.findMany({
        where: { userId, month: { in: months } },
        include: {
          stages: { select: { stage: true, totals: true } },
          user: { select: { role: true } }
        }
      }),
      db.user.findUnique({ where: { id: userId }, select: { fullName: true, role: true } }),
      db.staffEvalSummary.findMany({ where: { userId, periodKey: { in: periods } } }),
      loadSetting(db, year),
      loadGroups(db)
    ])
    const role = account?.role ?? evals[0]?.user?.role ?? null
    const sumOf = new Map(summaries.map((s) => [s.periodKey, s]))
    const yearSummary = sumOf.get(year) ?? null
    const person = personFrom(
      { userId, fullName: account?.fullName ?? evals[0]?.fullName ?? '', role },
      evals,
      yearSummary,
      months,
      groupOf
    )
    const isPrincipal = role === Role.PRINCIPAL
    const decision = decisionOf(person)
    let principalName: string | null = null
    if (!isPrincipal) {
      principalName = decision?.decidedByName || null
      if (!principalName) {
        const p = await db.user.findFirst({
          where: { role: Role.PRINCIPAL, deletedAt: null, lockedAt: null, status: 'ACTIVE' },
          orderBy: { createdAt: 'asc' },
          select: { fullName: true }
        })
        principalName = p?.fullName ?? null
      }
    }
    const quarters = [1, 2, 3, 4].map((n) => {
      const key = `${year}-Q${n}`
      const qm = person.months.slice((n - 1) * 3, n * 3)
      const { average, count } = averageOf(qm.map((m) => m.total))
      const qp: Person = {
        ...person,
        months: qm,
        summary: sumOf.get(key) ?? null,
        average,
        monthCount: count
      }
      return { period: key, average, monthCount: count, decision: decisionOf(qp) }
    })
    const now = clock.now()
    const dto: StaffEvalYearDto = {
      year,
      userId,
      fullName: person.fullName,
      departmentName: person.departmentName,
      positionName: person.positionName,
      isPrincipal,
      principalName,
      months: person.months,
      quarters,
      average: person.average,
      monthCount: person.monthCount,
      selfRank: yearSummary?.selfRank ?? null,
      canSelfRank:
        self &&
        role !== Role.STUDENT &&
        vnMonthKey(now) >= `${year}-12` &&
        person.average !== null &&
        decision === null,
      schoolRank: setting.schoolRank,
      decision
    }
    return { dto, person }
  }

  const mine = async (user: AuthUser, year: string) =>
    (await yearView(prisma, user.id, year, true)).dto

  async function person(user: AuthUser, canConfig: boolean, userId: string, year: string) {
    const actor = actorOf(user, canConfig)
    const view = await yearView(prisma, userId, year, userId === actor.id)
    if (userId === actor.id) return view.dto
    const p = view.person
    const hasEval = p.months.some((m) => m.state !== 'NONE')
    if (!hasEval) throw new HttpError(404, 'not_found', 'Không tìm thấy kết quả của người này')
    const depts = await loadDepartments(prisma)
    if (relationOf(actor, subjectOf(p), depts) !== 'CHAIN') throw forbidden()
    return view.dto
  }

  // ---------- Tự xếp loại ----------

  async function putSelf(user: AuthUser, input: { year: string; rank: StaffEvalRank }) {
    const now = clock.now()
    try {
      await prisma.$transaction(async (tx) => {
        await lockPeriod(tx, input.year)
        const { dto, person: p } = await yearView(tx, user.id, input.year, true)
        if (dto.decision !== null) throw invalidStatus('Kết quả năm đã được chốt')
        if (!dto.canSelfRank) throw invalidStatus('Chưa thể tự xếp loại năm này')
        if (dto.isPrincipal && dto.schoolRank && rankAbove(input.rank, dto.schoolRank))
          throw new HttpError(
            400,
            'rank_above_school',
            'Mức tự xếp loại không được cao hơn mức của nhà trường'
          )
        await tx.staffEvalSummary.upsert({
          where: { userId_periodKey: { userId: user.id, periodKey: input.year } },
          create: {
            userId: user.id,
            periodKey: input.year,
            fullName: p.fullName,
            departmentId: p.departmentId,
            departmentName: p.departmentName,
            positionName: p.positionName,
            quotaGroup: p.quotaGroup,
            selfRank: input.rank,
            selfRankAt: now
          },
          update: { selfRank: input.rank, selfRankAt: now }
        })
      }, LONG_TX)
    } catch (err) {
      if (isRetryableConflict(err)) throw conflict()
      throw err
    }
  }

  // ---------- Chốt ----------

  async function decide(user: AuthUser, canConfig: boolean, input: SummaryDecideInput) {
    const actor = actorOf(user, canConfig)
    if (actor.role !== Role.PRINCIPAL) throw forbidden()
    const ids = input.items.map((i) => i.userId)
    if (new Set(ids).size !== ids.length)
      throw new HttpError(400, 'duplicate', 'Một người xuất hiện hai lần')
    const { period } = input
    const months = monthsOf(period)
    const now = clock.now()
    try {
      await prisma.$transaction(async (tx) => {
        await lockPeriod(tx, period)
        const evs = await tx.staffEvaluation.findMany({
          where: { userId: { in: ids }, month: { in: months } },
          select: { id: true }
        })
        // Một phiếu tháng được mở lại cùng lúc phải chờ giao dịch này (hoặc ngược lại).
        await lockEvaluations(
          tx,
          evs.map((e) => e.id)
        )
        const loaded = await loadPeriod(tx, period)
        const { setting, depts } = loaded
        const table = loaded.people.filter(inTable)
        const byUser = new Map(table.filter((p) => p.userId).map((p) => [p.userId!, p]))
        const picked = input.items.map((i) => ({ item: i, p: byUser.get(i.userId) }))
        const found = picked.filter((x) => x.p).map((x) => ({ ...x, p: x.p! }))
        const allNames = names(found.map((x) => x.p))

        if (!closableAt(period, now))
          throw failWith(
            409,
            'period_open',
            `Đến tháng ${months.at(-1)!.slice(5)}/${months.at(-1)!.slice(0, 4)} mới chốt được`,
            allNames
          )

        const missing = picked.filter((x) => !x.p || x.item.userId === actor.id)
        if (missing.length > 0) {
          const users = await tx.user.findMany({
            where: { id: { in: missing.map((x) => x.item.userId) } },
            select: { fullName: true }
          })
          if (missing.some((x) => x.item.userId === actor.id))
            throw failWith(403, 'forbidden', 'Không tự xếp loại chính mình', names(users))
          throw failWith(404, 'not_found', 'Không có phiếu đánh giá trong kỳ này', names(users))
        }

        const stage = (
          bad: typeof found,
          status: number,
          code: string,
          message: string,
          extra?: Record<string, unknown>
        ) => {
          if (bad.length > 0)
            throw failWith(status, code, message, names(bad.map((x) => x.p)), extra)
        }
        stage(
          found.filter((x) => x.p.summary?.finalRank != null),
          409,
          'already_decided',
          'Đã chốt, không chốt lại được'
        )
        stage(
          found.filter((x) => x.p.hasPending),
          409,
          'months_pending',
          'Còn tháng chưa được duyệt'
        )
        stage(
          found.filter((x) => x.p.average === null),
          409,
          'no_score',
          'Chưa có điểm trong kỳ'
        )
        stage(
          found.filter((x) => round2(x.p.average!) !== round2(x.item.average)),
          409,
          'summary_outdated',
          'Điểm đã thay đổi, hãy tải lại'
        )
        stage(
          found.filter((x) => rankAbove(x.item.rank, scoreRankOf(x.p)!)),
          400,
          'rank_above_score',
          'Mức cao hơn mức theo điểm'
        )
        const overrides = new Map(found.map((x) => [x.p.key, x.item.rank]))
        const suggestions = suggestAll(table, depts, setting.quotaPct, overrides)
        stage(
          found.filter(
            (x) =>
              !x.item.reason &&
              decideReasonRequired(x.item.rank, suggestions.get(x.p.key)?.rank, x.p.failed)
          ),
          400,
          'reason_required',
          'Khác mức gợi ý, vui lòng ghi lý do'
        )

        // Chỉ tiêu: mức của người chưa chốt là mức theo điểm, xuất sắc coi như tốt.
        const scored = table.filter((p) => p.average !== null)
        const rankFor = (p: Person): StaffEvalRank => {
          const s = scoreRankOf(p)!
          return overrides.get(p.key) ?? p.summary?.finalRank ?? (s === 'EXCELLENT' ? 'GOOD' : s)
        }
        const scopes = quotaScopes(
          scored.map((p) => ({ group: p.quotaGroup, rank: rankFor(p) })),
          setting.quotaPct
        )
        const excellent = found.filter((x) => x.item.rank === 'EXCELLENT')
        const touched = new Set(
          excellent.length > 0 ? [ALL_STAFF_SCOPE, ...excellent.map((x) => x.p.quotaGroup)] : []
        )
        const over = scopes.filter((s) => touched.has(s.name) && s.excellent > s.max)
        if (over.length > 0 && !input.acceptOverQuota) {
          const overNames = new Set(over.map((s) => s.name))
          throw failWith(
            409,
            'quota_exceeded',
            'Vượt chỉ tiêu Hoàn thành xuất sắc',
            names(
              excellent
                .filter((x) => overNames.has(ALL_STAFF_SCOPE) || overNames.has(x.p.quotaGroup))
                .map((x) => x.p)
            ),
            { scopes: over }
          )
        }

        for (const { item, p } of found) {
          const data = {
            fullName: p.fullName,
            departmentId: p.departmentId,
            departmentName: p.departmentName,
            positionName: p.positionName,
            quotaGroup: p.quotaGroup,
            finalRank: item.rank,
            finalReason: item.reason,
            average: p.average!,
            monthCount: p.monthCount,
            months: p.months as unknown as Prisma.InputJsonValue,
            decidedById: actor.id,
            decidedByName: actor.fullName,
            decidedAt: now
          }
          const row = await tx.staffEvalSummary.upsert({
            where: { userId_periodKey: { userId: item.userId, periodKey: period } },
            create: { userId: item.userId, periodKey: period, ...data },
            update: data
          })
          await tx.staffEvalSummaryEvent.create({
            data: {
              summaryId: row.id,
              actorId: actor.id,
              actorName: actor.fullName,
              action: 'decided',
              note: `${STAFF_EVAL_RANK_LABEL[item.rank]}${item.reason ? `. Lý do: ${item.reason}` : ''}`,
              at: now
            }
          })
        }
      }, LONG_TX)
    } catch (err) {
      if (isRetryableConflict(err)) throw conflict()
      throw err
    }
    await notifier.notify(ids, { type: 'staff_eval_ranked', period })
  }

  async function undecide(
    user: AuthUser,
    canConfig: boolean,
    input: { period: string; userId: string; reason: string }
  ) {
    const actor: Actor = actorOf(user, canConfig)
    if (actor.role !== Role.PRINCIPAL || input.userId === actor.id) throw forbidden()
    try {
      await prisma.$transaction(async (tx) => {
        await lockPeriod(tx, input.period)
        const s = await tx.staffEvalSummary.findUnique({
          where: { userId_periodKey: { userId: input.userId, periodKey: input.period } }
        })
        if (!s || s.finalRank === null) throw invalidStatus('Kết quả này chưa được chốt')
        await undecideSummary(tx, {
          summaryId: s.id,
          actor,
          reason: input.reason,
          now: clock.now()
        })
      }, LONG_TX)
    } catch (err) {
      if (isRetryableConflict(err)) throw conflict()
      throw err
    }
  }

  // ---------- Chỉ tiêu và mức của nhà trường ----------

  async function putPeriod(
    period: string,
    input: { quotaPct: 20 | 25; quotaNote: string | null; schoolRank: StaffEvalRank | null }
  ) {
    if (input.quotaPct === 25 && !input.quotaNote)
      throw new HttpError(400, 'quota_note_required', 'Chỉ tiêu 25% phải ghi căn cứ')
    if (input.schoolRank !== null && !isYearPeriod(period))
      throw new HttpError(400, 'school_rank_year_only', 'Mức của nhà trường chỉ đặt cho kỳ năm')
    const data = {
      quotaPct: input.quotaPct,
      quotaNote: input.quotaPct === 25 ? input.quotaNote : null,
      schoolRank: input.schoolRank
    }
    await prisma.$transaction(async (tx) => {
      await lockPeriod(tx, period)
      await tx.staffEvalPeriod.upsert({
        where: { periodKey: period },
        create: { periodKey: period, ...data },
        update: data
      })
    })
  }

  return { list, mine, person, putSelf, decide, undecide, putPeriod }
}
