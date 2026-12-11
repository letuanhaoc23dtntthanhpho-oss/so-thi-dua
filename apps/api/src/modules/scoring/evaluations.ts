import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  EDIT_WINDOW_MS,
  evaluationPatchSchema,
  historyExportQuerySchema,
  historyQuerySchema,
  criterionScore,
  isAppealWindowOpen,
  NO_VIOLATION_NOTE,
  rawDeduction,
  vnDateTimeText,
  undoSchema,
  vnDayKey,
  vnDayRangeUtc,
  weekStartOf,
  type EvaluationDetailDto,
  type EvaluationDetails,
  type EvaluationPatchInput,
  type EvaluationHistoryRowDto,
  type HistoryExportQuery,
  type HistoryQuery,
  type Paged,
  type UndoResultDto
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, sendXlsx, skipTake } from '../../lib/table'
import { requireAnyCap, requireCap, type AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { ScoringDeps } from './deps'
import { detailsOf, evaluationInclude, toEvaluationRowDto } from './evaluation-dto'
import { collectEvidenceKeys, deleteUnreferencedPhotos, savePhotos } from './photos'

export const UNDO_WINDOW_MS = 300_000
const idParams = z.object({ id: z.string().uuid() })
const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy dòng điểm')

export function createEvaluationService(deps: ScoringDeps) {
  const { prisma, clock, storage } = deps

  async function load(id: string) {
    const row = await prisma.evaluation.findUnique({ where: { id }, include: evaluationInclude })
    if (!row) throw notFound()
    return row
  }

  function toDetail(row: Awaited<ReturnType<typeof load>>, actor: AuthUser): EvaluationDetailDto {
    return {
      ...toEvaluationRowDto(row, actor, clock.now()),
      photoUrls: row.photoKeys.map((k) => storage.signGetUrl(k))
    }
  }

  function historyWhere(actor: AuthUser, q: HistoryExportQuery): Prisma.EvaluationWhereInput {
    const today = vnDayKey(clock.now())
    const from = q.from ?? (q.to ? weekStartOf(q.to) : weekStartOf(today))
    const to = q.to ?? today
    const and: Prisma.EvaluationWhereInput[] = []
    if (q.classId) {
      and.push({ OR: [{ classId: q.classId }, { target: { classId: q.classId } }] })
    }
    if (q.q) {
      and.push({ targetName: { contains: q.q, mode: 'insensitive' as const } })
    }
    return {
      scorerId: actor.id,
      createdAt: { gte: vnDayRangeUtc(from).from, lt: vnDayRangeUtc(to).to },
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.criterionId ? { criterionId: q.criterionId } : {}),
      ...(and.length ? { AND: and } : {})
    }
  }

  async function withOpenAppeal(
    rows: Prisma.EvaluationGetPayload<{ include: typeof evaluationInclude }>[],
    actor: AuthUser
  ): Promise<EvaluationHistoryRowDto[]> {
    const now = clock.now()
    const open = await prisma.appeal.findMany({
      where: { status: 'OPEN', evaluationId: { in: rows.map((r) => r.id) } },
      select: { evaluationId: true }
    })
    const openIds = new Set(open.map((a) => a.evaluationId))
    return rows.map((r) => ({
      ...toEvaluationRowDto(r, actor, now),
      openAppeal: openIds.has(r.id)
    }))
  }

  /** Lịch sử = các lượt do chính người gọi chấm (D-83). */
  async function history(
    actor: AuthUser,
    q: HistoryQuery
  ): Promise<Paged<EvaluationHistoryRowDto>> {
    const where = historyWhere(actor, q)
    const [total, rows] = await Promise.all([
      prisma.evaluation.count({ where }),
      prisma.evaluation.findMany({
        where,
        include: evaluationInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...skipTake(q)
      })
    ])
    return { items: await withOpenAppeal(rows, actor), total }
  }

  async function exportRows(actor: AuthUser, q: HistoryExportQuery) {
    const where = historyWhere(actor, q)
    assertExportSize(await prisma.evaluation.count({ where }))
    return prisma.evaluation.findMany({
      where,
      include: evaluationInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
  }

  async function detail(actor: AuthUser, id: string): Promise<EvaluationDetailDto> {
    return toDetail(await load(id), actor)
  }

  async function patch(
    actor: AuthUser,
    id: string,
    input: EvaluationPatchInput
  ): Promise<EvaluationDetailDto> {
    // Kiểm quyền sơ bộ trước khi ghi ảnh; kiểm lại trong giao dịch có khóa dòng.
    const pre = await load(id)
    const isAdmin = capabilitiesOf(actor).editAnyScore
    if (!(pre.scorerId === actor.id || isAdmin)) {
      throw new HttpError(403, 'forbidden', 'Bạn không có quyền sửa dòng điểm này')
    }
    const now = clock.now()
    let newKeys: string[] = []
    if (input.image !== undefined) newKeys = await savePhotos(storage, [input.image], now)
    let oldKeys: string[] = []
    try {
      oldKeys = await prisma.$transaction(async (tx) => {
        // Khóa dòng: đề nghị được chấp nhận đồng thời không bị ghi đè.
        await tx.$queryRaw`SELECT id FROM "Evaluation" WHERE id = ${id}::uuid FOR UPDATE`
        const row = await tx.evaluation.findUnique({ where: { id }, include: evaluationInclude })
        if (!row) throw notFound()
        if (!isAdmin) {
          const locked = await tx.appeal.count({
            where: { evaluationId: id, status: { in: ['OPEN', 'ACCEPTED', 'REJECTED'] } }
          })
          if (locked > 0) {
            throw new HttpError(
              403,
              'appeal_locked',
              'Dòng điểm đang có đề nghị xem lại — chỉ GV nề nếp hoặc Quản trị sửa được'
            )
          }
          if (now.getTime() - row.createdAt.getTime() >= EDIT_WINDOW_MS) {
            throw new HttpError(
              403,
              'edit_window_expired',
              'Đã quá 24 giờ, bạn không thể sửa dòng điểm này'
            )
          }
          if (!isAppealWindowOpen(row.createdAt, now)) {
            throw new HttpError(
              403,
              'appeal_window_closed',
              'Đã hết tuần chấm của dòng điểm này, bạn không thể sửa nữa'
            )
          }
        }
        const data: Prisma.EvaluationUpdateInput = {}
        let deduction = row.deduction.toNumber()
        if (input.levels !== undefined ||
          input.extras !== undefined ||
          input.legacyExtra !== undefined) {
          if (row.criterionId === null && row.source === 'REMINDER') {
            throw new HttpError(400, 'validation_failed', 'Dòng Nhắc nhở không có mức trừ')
          }
          const cur = detailsOf(row)
          const qty = new Map(input.levels?.map((l) => [l.levelId, l.quantity]) ?? [])
          for (const lid of qty.keys()) {
            if (!cur.levels.some((l) => l.levelId === lid)) {
              throw new HttpError(400, 'validation_failed', 'Mức trừ không thuộc dòng điểm này', {
                levelId: lid
              })
            }
          }
          const levels = cur.levels.map((l) => ({
            ...l,
            quantity: qty.get(l.levelId) ?? l.quantity
          }))
          // Client cũ (`legacyExtra`): chỉ thay phần tử đầu, giữ các dòng còn lại.
          let extras = input.extras ?? cur.extras
          if (input.extras === undefined && input.legacyExtra !== undefined) {
            const first = cur.extras[0]
            if (JSON.stringify(first) !== JSON.stringify(input.legacyExtra)) {
              extras = [input.legacyExtra, ...cur.extras.slice(1)]
            }
          }
          const unchanged =
            levels.every((l, i) => l.quantity === cur.levels[i]!.quantity) &&
            JSON.stringify(extras) === JSON.stringify(cur.extras)
          // Dòng đã điều chỉnh qua đề nghị (details.adjustment): giữ nguyên điểm đặt tay nếu
          // người sửa không đổi mức/phát sinh; nếu đổi thì tính lại và bỏ adjustment (ghi đè có chủ ý).
          if (!unchanged) {
            const next: EvaluationDetails = { levels, extras }
            const r = criterionScore(row.maxScore.toNumber(), next)
            data.details = next as unknown as Prisma.InputJsonValue
            data.score = r.score
            data.deduction = r.deduction
            deduction = rawDeduction(next)
          }
        }
        if (input.note !== undefined)
          data.note = input.note === null || input.note === '' ? null : input.note
        if (newKeys.length) data.photoKeys = newKeys
        // D-95: dòng còn điểm trừ phải có ảnh.
        const touchedDeduction = data.details !== undefined
        const photoCount = newKeys.length ? newKeys.length : row.photoKeys.length
        if (touchedDeduction && deduction > 0 && photoCount < 1) {
          throw new HttpError(400, 'photos_required', 'Phiếu có điểm trừ phải kèm 1–3 ảnh')
        }
        if (
          touchedDeduction &&
          deduction > 0 &&
          row.note === NO_VIOLATION_NOTE &&
          input.note === undefined
        ) {
          data.note = null
        }
        await tx.evaluation.update({ where: { id }, data })
        return newKeys.length ? row.photoKeys : []
      })
    } catch (e) {
      if (newKeys.length) {
        await storage
          .deleteMany(newKeys)
          .catch((err) => deps.logger.warn({ err }, 'Không xóa được ảnh'))
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw notFound()
      throw e
    }
    if (oldKeys.length) await deleteUnreferencedPhotos(deps, oldKeys)
    return toDetail(await load(id), actor)
  }

  async function remove(id: string): Promise<void> {
    let keys: string[]
    try {
      keys = await prisma.$transaction(async (tx) => {
        const row = await tx.evaluation.findUnique({ where: { id }, select: { photoKeys: true } })
        if (!row) throw notFound()
        const evidence = await collectEvidenceKeys(tx, { id })
        await tx.evaluation.delete({ where: { id } })
        return [...row.photoKeys, ...evidence]
      })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw notFound()
      throw e
    }
    await deleteUnreferencedPhotos(deps, keys)
  }

  async function undo(actor: AuthUser, ids: string[]): Promise<UndoResultDto> {
    const cutoff = new Date(clock.now().getTime() - UNDO_WINDOW_MS)
    const { deletedIds, keys } = await prisma.$transaction(async (tx) => {
      const rows = await tx.evaluation.findMany({
        where: {
          id: { in: ids },
          scorerId: actor.id,
          createdAt: { gte: cutoff },
          appeals: { none: {} }
        },
        select: { id: true, photoKeys: true }
      })
      const rowIds = rows.map((r) => r.id)
      const evidence = await collectEvidenceKeys(tx, { id: { in: rowIds } })
      await tx.evaluation.deleteMany({ where: { id: { in: rowIds } } })
      return {
        deletedIds: new Set(rowIds),
        keys: [...rows.flatMap((r) => r.photoKeys), ...evidence]
      }
    })
    await deleteUnreferencedPhotos(deps, keys)
    return {
      deleted: ids.filter((i) => deletedIds.has(i)),
      skipped: ids.filter((i) => !deletedIds.has(i))
    }
  }

  return { history, exportRows, detail, patch, remove, undo }
}

export function evaluationRoutes(deps: ScoringDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createEvaluationService(deps)
    const { clock } = deps
    const score = [requireCap('score')]

    app.get(
      '/scoring/history',
      { schema: { querystring: historyQuerySchema }, preHandler: score },
      async (req) => svc.history(req.user!, req.query)
    )
    app.get(
      '/scoring/history/export',
      { schema: { querystring: historyExportQuerySchema }, preHandler: score },
      async (req, reply) => {
        const rows = await svc.exportRows(req.user!, req.query)
        return sendXlsx(reply, {
          base: 'lich-su-cham',
          title: 'Lịch sử chấm của tôi',
          now: clock.now(),
          rows: rows.map((r) => toEvaluationRowDto(r, req.user!, clock.now())),
          columns: [
            { header: 'Thời gian', value: (r) => vnDateTimeText(new Date(r.createdAt)), width: 18 },
            { header: 'Nội dung', value: (r) => r.categoryName, width: 16 },
            { header: 'Đối tượng', value: (r) => r.targetName, width: 20 },
            { header: 'Lớp', value: (r) => r.className ?? '', width: 12 },
            { header: 'Tiêu chí', value: (r) => r.criterionName, width: 28 },
            { header: 'Điểm trừ', value: (r) => r.deduction, width: 10 },
            { header: 'Điểm', value: (r) => r.score, width: 8 },
            { header: 'Tối đa', value: (r) => r.maxScore, width: 8 },
            { header: 'Ghi chú', value: (r) => r.note, width: 30 },
            { header: 'Ảnh', value: (r) => r.photoCount, width: 6 }
          ]
        })
      }
    )
    app.get('/evaluations/:id', { schema: { params: idParams }, preHandler: score }, async (req) =>
      svc.detail(req.user!, req.params.id)
    )
    app.patch(
      '/evaluations/:id',
      {
        schema: { params: idParams, body: evaluationPatchSchema },
        bodyLimit: 13 * 1024 * 1024,
        preHandler: [requireAnyCap('score', 'editAnyScore')]
      },
      async (req) => svc.patch(req.user!, req.params.id, req.body)
    )
    app.delete(
      '/evaluations/:id',
      { schema: { params: idParams }, preHandler: [requireCap('editAnyScore')] },
      async (req, reply) => {
        await svc.remove(req.params.id)
        return reply.code(204).send()
      }
    )
    app.post('/scoring/undo', { schema: { body: undoSchema }, preHandler: score }, async (req) =>
      svc.undo(req.user!, req.body.evaluationIds)
    )
  }
}
