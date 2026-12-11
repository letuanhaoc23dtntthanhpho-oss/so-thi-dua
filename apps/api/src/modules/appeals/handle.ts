import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  appealAcceptSchema,
  APPEAL_OVERDUE_MS,
  APPEAL_STATUS_LABEL,
  APPEAL_SUBMITTER_LABEL,
  appealExportQuerySchema,
  appealListQuerySchema,
  vnDateTimeText,
  vnDayRangeUtc,
  appealRejectSchema,
  isValidScore,
  vnDayKey,
  weekStartOf,
  type AppealAcceptInput,
  type AppealDetailDto,
  type AppealDto,
  type AppealExportQuery,
  type AppealListQuery,
  type AppealRejectInput,
  type Paged
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, sendXlsx, skipTake } from '../../lib/table'
import { requireCap, type AuthUser } from '../../plugins/auth'
import { detailsOf } from '../scoring/evaluation-dto'
import { appealInclude, targetNameOf, toAppealDto, type AppealRow } from './appeal-dto'
import type { AppealDeps } from './deps'
import { appealSubmitterSideIds } from './recipients'

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy đề nghị')

export function createAppealHandleService(deps: AppealDeps) {
  const { prisma, clock, storage, notifier } = deps

  async function load(id: string): Promise<AppealRow> {
    const row = await prisma.appeal.findUnique({ where: { id }, include: appealInclude })
    if (!row) throw notFound()
    return row
  }

  function listWhere(q: AppealExportQuery, actor: AuthUser): Prisma.AppealWhereInput {
    const and: Prisma.AppealWhereInput[] = []
    if (q.status === 'OPEN') and.push({ status: 'OPEN' })
    else if (q.status === 'RESOLVED') and.push({ status: { in: ['ACCEPTED', 'REJECTED'] } })
    if (q.overdue) {
      and.push({
        status: 'OPEN',
        createdAt: { lt: new Date(clock.now().getTime() - APPEAL_OVERDUE_MS) }
      })
    }
    if (q.classId) and.push({ classId: q.classId })
    if (q.categoryId) and.push({ evaluation: { categoryId: q.categoryId } })
    if (q.from || q.to) {
      and.push({
        createdAt: {
          ...(q.from ? { gte: vnDayRangeUtc(q.from).from } : {}),
          ...(q.to ? { lt: vnDayRangeUtc(q.to).to } : {})
        }
      })
    }
    if (q.q) {
      const contains = { contains: q.q, mode: 'insensitive' as const }
      // Học sinh (Cờ đỏ) không được dò tên người gửi (D-53): chỉ tìm theo tên đối tượng.
      and.push(
        actor.role === 'STUDENT'
          ? { evaluation: { targetName: contains } }
          : { OR: [{ submittedByName: contains }, { evaluation: { targetName: contains } }] }
      )
    }
    return and.length ? { AND: and } : {}
  }

  function orderOf(q: AppealExportQuery): Prisma.AppealOrderByWithRelationInput[] {
    if (q.status === 'OPEN') return [{ createdAt: 'asc' }, { id: 'asc' }]
    if (q.status === 'RESOLVED') return [{ resolvedAt: 'desc' }, { id: 'asc' }]
    return [{ createdAt: 'desc' }, { id: 'asc' }]
  }

  async function list(actor: AuthUser, q: AppealListQuery): Promise<Paged<AppealDto>> {
    const where = listWhere(q, actor)
    const [total, rows] = await Promise.all([
      prisma.appeal.count({ where }),
      prisma.appeal.findMany({
        where,
        include: appealInclude,
        orderBy: orderOf(q),
        ...skipTake(q)
      })
    ])
    const now = clock.now()
    return { items: rows.map((r) => toAppealDto(r, actor, now)), total }
  }

  async function exportRows(actor: AuthUser, q: AppealExportQuery): Promise<AppealDto[]> {
    const where = listWhere(q, actor)
    assertExportSize(await prisma.appeal.count({ where }))
    const rows = await prisma.appeal.findMany({
      where,
      include: appealInclude,
      orderBy: orderOf(q)
    })
    const now = clock.now()
    return rows.map((r) => toAppealDto(r, actor, now))
  }
  async function detail(actor: AuthUser, id: string): Promise<AppealDetailDto> {
    const row = await load(id)
    return {
      ...toAppealDto(row, actor, clock.now()),
      photoUrls: row.evaluation.photoKeys.map((k) => storage.signGetUrl(k)),
      evidenceUrl: row.evidenceKey ? storage.signGetUrl(row.evidenceKey) : null
    }
  }

  async function resolve(
    actor: AuthUser,
    id: string,
    mode: { accepted: true; newScore: number; note?: string } | { accepted: false; note: string }
  ): Promise<AppealDetailDto> {
    const row = await load(id)
    if (row.submittedById === actor.id) {
      throw new HttpError(403, 'own_appeal', 'Bạn không thể tự xử lý đề nghị của mình')
    }
    const e = row.evaluation
    const now = clock.now()
    await prisma.$transaction(async (tx) => {
      // Khóa dòng điểm rồi đọc lại: không ghi đè bản sửa đồng thời (cùng khóa với PATCH /evaluations/:id).
      await tx.$queryRaw`SELECT id FROM "Evaluation" WHERE id = ${e.id}::uuid FOR UPDATE`
      const fresh = await tx.evaluation.findUnique({ where: { id: e.id } })
      if (!fresh) throw notFound()
      const maxScore = fresh.maxScore.toNumber()
      if (mode.accepted && !isValidScore(mode.newScore, maxScore)) {
        throw new HttpError(
          400,
          'invalid_score',
          `Điểm phải là bội số của 0,25, từ 0 đến ${maxScore}`
        )
      }
      const { count } = await tx.appeal.updateMany({
        where: { id, status: 'OPEN' },
        data: mode.accepted
          ? {
              status: 'ACCEPTED',
              newScore: mode.newScore,
              resolutionNote: mode.note || null,
              resolvedById: actor.id,
              resolvedAt: now
            }
          : {
              status: 'REJECTED',
              resolutionNote: mode.note,
              resolvedById: actor.id,
              resolvedAt: now
            }
      })
      if (count === 0) throw new HttpError(409, 'already_resolved', 'Đề nghị đã được xử lý')
      if (mode.accepted) {
        await tx.evaluation.update({
          where: { id: e.id },
          data: {
            score: mode.newScore,
            deduction: maxScore - mode.newScore,
            details: {
              ...detailsOf(fresh),
              adjustment: { newScore: mode.newScore, appealId: id }
            } as unknown as Prisma.InputJsonValue
          }
        })
      }
    })
    const recipients = (await appealSubmitterSideIds(prisma, row)).filter((u) => u !== actor.id)
    await notifier.notify(recipients, {
      type: 'appeal_resolved',
      appealId: id,
      accepted: mode.accepted,
      criterionName: e.criterionName,
      targetName: targetNameOf(e),
      newScore: mode.accepted ? mode.newScore : null,
      maxScore: e.maxScore.toNumber(),
      weekStart: weekStartOf(vnDayKey(e.createdAt)),
      classId: row.classId
    })
    return detail(actor, id)
  }

  return {
    list,
    exportRows,
    detail,
    accept: (actor: AuthUser, id: string, input: AppealAcceptInput) =>
      resolve(actor, id, { accepted: true, newScore: input.newScore, note: input.note }),
    reject: (actor: AuthUser, id: string, input: AppealRejectInput) =>
      resolve(actor, id, { accepted: false, note: input.note })
  }
}

export function appealHandleRoutes(deps: AppealDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createAppealHandleService(deps)
    const params = z.object({ id: z.string().uuid() })
    const view = [requireCap('viewAppeals')]
    const handle = [requireCap('handleAppeals')]
    app.get(
      '/appeals',
      { schema: { querystring: appealListQuerySchema }, preHandler: view },
      async (req) => svc.list(req.user!, req.query)
    )
    app.get(
      '/appeals/export',
      { schema: { querystring: appealExportQuerySchema }, preHandler: view },
      async (req, reply) => {
        const rows = await svc.exportRows(req.user!, req.query)
        const at = (iso: string | null) => (iso ? vnDateTimeText(new Date(iso)) : '')
        return sendXlsx(reply, {
          base: 'de-nghi-xem-lai',
          title: 'Đề nghị xem lại',
          now: deps.clock.now(),
          rows,
          columns: [
            { header: 'Ngày gửi', value: (a) => at(a.createdAt), width: 18 },
            {
              header: 'Hạn xử lý',
              value: (a) => at(new Date(Date.parse(a.createdAt) + APPEAL_OVERDUE_MS).toISOString()),
              width: 18
            },
            { header: 'Quá hạn', value: (a) => (a.overdue ? 'Có' : ''), width: 10 },
            { header: 'Lớp', value: (a) => a.className, width: 12 },
            { header: 'Mục', value: (a) => a.evaluation.categoryName, width: 12 },
            { header: 'Đối tượng', value: (a) => a.evaluation.targetName, width: 20 },
            { header: 'Tiêu chí', value: (a) => a.evaluation.criterionName, width: 28 },
            {
              header: 'Điểm',
              value: (a) => `${a.evaluation.score}/${a.evaluation.maxScore}`,
              width: 10
            },
            {
              header: 'Người gửi',
              value: (a) =>
                a.submitter.fullName === null
                  ? null
                  : `${a.submitter.fullName} (${APPEAL_SUBMITTER_LABEL[a.submitter.kind]})`,
              width: 28
            },
            { header: 'Lý do', value: (a) => a.reason, width: 40 },
            { header: 'Trạng thái', value: (a) => APPEAL_STATUS_LABEL[a.status], width: 14 },
            { header: 'Kết quả', value: (a) => a.resolutionNote, width: 30 },
            { header: 'Người xử lý', value: (a) => a.resolvedByName, width: 24 },
            { header: 'Ngày xử lý', value: (a) => at(a.resolvedAt), width: 18 }
          ]
        })
      }
    )
    app.get('/appeals/:id', { schema: { params }, preHandler: view }, async (req) =>
      svc.detail(req.user!, req.params.id)
    )
    app.post(
      '/appeals/:id/accept',
      { schema: { params, body: appealAcceptSchema }, preHandler: handle },
      async (req) => svc.accept(req.user!, req.params.id, req.body)
    )
    app.post(
      '/appeals/:id/reject',
      { schema: { params, body: appealRejectSchema }, preHandler: handle },
      async (req) => svc.reject(req.user!, req.params.id, req.body)
    )
  }
}
