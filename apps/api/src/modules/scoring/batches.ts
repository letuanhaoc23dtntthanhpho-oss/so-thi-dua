import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  isValidScore,
  NO_VIOLATION_NOTE,
  REMINDER_NAME,
  scoringBatchSchema,
  type ScoringBatchInput,
  type ScoringBatchResultDto
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import { requireCap, type AuthUser } from '../../plugins/auth'
import type { ScoringDeps } from './deps'
import { evaluationInclude, toEvaluationRowDto } from './evaluation-dto'
import { savePhotos } from './photos'
import { loadTarget, targetColumns } from './targets'

type Line = {
  criterionId: string | null
  criterionName: string
  maxScore: number
  score: number
  note: string | null
}

const prismaCode = (e: unknown): string | undefined =>
  typeof e === 'object' && e !== null ? (e as { code?: string }).code : undefined

export function createBatchService(deps: ScoringDeps) {
  const { prisma, clock, storage, logger } = deps

  async function existing(
    actor: AuthUser,
    batchId: string
  ): Promise<{ status: 200; body: ScoringBatchResultDto } | null> {
    const batch = await prisma.scoringBatch.findUnique({ where: { id: batchId } })
    if (!batch) return null
    if (batch.scorerId !== actor.id) {
      throw new HttpError(409, 'batch_conflict', 'Mã lần lưu đã được dùng')
    }
    const rows = await prisma.evaluation.findMany({
      where: { batchId },
      include: evaluationInclude,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })
    return { status: 200, body: await toResult(actor, batchId, rows, null) }
  }

  async function toResult(
    actor: AuthUser,
    batchId: string,
    rows: Prisma.EvaluationGetPayload<{ include: typeof evaluationInclude }>[],
    order: string[] | null
  ): Promise<ScoringBatchResultDto> {
    const now = clock.now()
    let sorted = rows
    if (order) {
      const rank = new Map(order.map((id, i) => [id, i]))
      sorted = [...rows].sort(
        (x, y) => (rank.get(x.criterionId ?? '') ?? 0) - (rank.get(y.criterionId ?? '') ?? 0)
      )
    } else {
      // gửi lại: sắp theo thứ tự tiêu chí hiện tại, dòng đã mất tiêu chí xuống cuối
      const crit = await prisma.criterion.findMany({
        where: { id: { in: rows.map((r) => r.criterionId).filter((x): x is string => !!x) } },
        orderBy: { createdAt: 'asc' },
        select: { id: true }
      })
      const rank = new Map(crit.map((c, i) => [c.id, i]))
      sorted = [...rows].sort(
        (x, y) =>
          (x.criterionId ? (rank.get(x.criterionId) ?? 1e6) : -1) -
          (y.criterionId ? (rank.get(y.criterionId) ?? 1e6) : -1)
      )
    }
    return { batchId, evaluations: sorted.map((r) => toEvaluationRowDto(r, actor, now)) }
  }

  async function buildLines(input: ScoringBatchInput): Promise<{ lines: Line[]; order: string[] }> {
    if (input.mode === 'REMINDER') {
      return {
        lines: [
          {
            criterionId: null,
            criterionName: REMINDER_NAME,
            maxScore: 0,
            score: 0,
            note: input.note || null
          }
        ],
        order: []
      }
    }
    const criteria = await prisma.criterion.findMany({
      where: { tab: input.tab },
      orderBy: { createdAt: 'asc' }
    })
    const order = criteria.map((c) => c.id)
    const byId = new Map(criteria.map((c) => [c.id, c]))

    if (input.mode === 'SKIP') {
      if (criteria.length === 0) {
        throw new HttpError(400, 'no_criteria', 'Tab này chưa có tiêu chí')
      }
      return {
        lines: criteria.map((c) => ({
          criterionId: c.id,
          criterionName: c.name,
          maxScore: c.maxScore.toNumber(),
          score: c.maxScore.toNumber(),
          note: NO_VIOLATION_NOTE
        })),
        order
      }
    }

    if (input.mode === 'AI') {
      const sent = new Set(input.items.map((i) => i.criterionId))
      if (
        sent.size !== input.items.length ||
        sent.size !== byId.size ||
        [...sent].some((id) => !byId.has(id))
      ) {
        throw new HttpError(400, 'criteria_mismatch', 'Tiêu chí vừa thay đổi, hãy phân tích lại')
      }
    } else {
      // MANUAL
      for (const it of input.items) {
        if (!byId.has(it.criterionId)) {
          throw new HttpError(400, 'invalid_criterion', 'Tiêu chí không thuộc tab này')
        }
      }
    }

    const lines = input.items.map((it): Line => {
      const c = byId.get(it.criterionId)!
      const max = c.maxScore.toNumber()
      if (!isValidScore(it.score, max)) {
        throw new HttpError(400, 'invalid_score', `Điểm phải là bội số của 0.5, từ 0 đến ${max}`, {
          criterionId: c.id
        })
      }
      return {
        criterionId: c.id,
        criterionName: c.name,
        maxScore: max,
        score: it.score,
        note: it.note ? it.note : null
      }
    })
    lines.sort((x, y) => order.indexOf(x.criterionId!) - order.indexOf(y.criterionId!))
    return { lines, order }
  }

  async function save(
    actor: AuthUser,
    input: ScoringBatchInput
  ): Promise<{ status: 200 | 201; body: ScoringBatchResultDto }> {
    const prior = await existing(actor, input.batchId)
    if (prior) return prior

    await loadTarget(prisma, input.tab, input.targetId)
    const { lines, order } = await buildLines(input)

    const images = 'images' in input && input.images ? input.images : []
    const now = clock.now()
    const keys = await savePhotos(storage, images, now)

    try {
      const rows = await prisma.$transaction(async (tx) => {
        await tx.scoringBatch.create({
          data: { id: input.batchId, scorerId: actor.id, createdAt: now }
        })
        await tx.evaluation.createMany({
          data: lines.map((l) => ({
            batchId: input.batchId,
            tab: input.tab,
            source: input.mode,
            criterionId: l.criterionId,
            criterionName: l.criterionName,
            maxScore: l.maxScore,
            score: l.score,
            note: l.note,
            photoKeys: keys,
            scorerId: actor.id,
            scorerName: actor.fullName,
            createdAt: now,
            ...targetColumns(input.tab, input.targetId)
          }))
        })
        return tx.evaluation.findMany({
          where: { batchId: input.batchId },
          include: evaluationInclude
        })
      })
      return { status: 201, body: await toResult(actor, input.batchId, rows, order) }
    } catch (e) {
      await storage.deleteMany(keys).catch((err) => {
        logger.warn({ err, keys }, 'Không dọn được ảnh sau khi lưu lượt chấm lỗi')
      })
      const code = prismaCode(e)
      if (code === 'P2002') {
        const again = await existing(actor, input.batchId)
        if (again) return again
      }
      if (code === 'P2003') {
        throw new HttpError(404, 'not_found', 'Không tìm thấy đối tượng chấm')
      }
      throw e
    }
  }

  return { save }
}

export function batchRoutes(deps: ScoringDeps): FastifyPluginAsync {
  const service = createBatchService(deps)
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    app.post(
      '/scoring/batches',
      {
        schema: { body: scoringBatchSchema },
        bodyLimit: 13 * 1024 * 1024,
        preHandler: [requireCap('score')]
      },
      async (req, reply) => {
        const { status, body } = await service.save(req.user!, req.body)
        return reply.code(status).send(body)
      }
    )
  }
}
