import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  criterionScore,
  NO_VIOLATION_NOTE,
  rawDeduction,
  REMINDER_NAME,
  scoringBatchSchema,
  type EvaluationDetails,
  type ScoreItemInput,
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
  deduction: number
  details: EvaluationDetails
  note: string | null
}

const prismaCode = (e: unknown): string | undefined =>
  typeof e === 'object' && e !== null ? (e as { code?: string }).code : undefined

const invalid = (message: string, details?: unknown) =>
  new HttpError(400, 'validation_failed', message, details)

const EMPTY: EvaluationDetails = { levels: [], extra: null }

export function createBatchService(deps: ScoringDeps) {
  const { prisma, clock, storage, logger } = deps

  async function toResult(
    actor: AuthUser,
    batchId: string,
    rows: Prisma.EvaluationGetPayload<{ include: typeof evaluationInclude }>[]
  ): Promise<ScoringBatchResultDto> {
    const now = clock.now()
    const sorted = [...rows].sort(
      (x, y) =>
        (x.criterion?.sortOrder ?? -1) - (y.criterion?.sortOrder ?? -1) ||
        x.createdAt.getTime() - y.createdAt.getTime() ||
        (x.id < y.id ? -1 : 1)
    )
    return { batchId, evaluations: sorted.map((r) => toEvaluationRowDto(r, actor, now)) }
  }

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
      include: evaluationInclude
    })
    return { status: 200, body: await toResult(actor, batchId, rows) }
  }

  async function buildLines(input: ScoringBatchInput): Promise<Line[]> {
    if (input.mode === 'REMINDER') {
      return [
        {
          criterionId: null,
          criterionName: REMINDER_NAME,
          maxScore: 0,
          score: 0,
          deduction: 0,
          details: EMPTY,
          note: input.note || null
        }
      ]
    }
    const criteria = await prisma.criterion.findMany({
      where: { categoryId: input.categoryId, deletedAt: null },
      include: { levels: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
    })
    if (criteria.length === 0) {
      throw new HttpError(400, 'no_criteria', 'Nội dung này chưa có tiêu chí')
    }
    const itemsOf = new Map<string, ScoreItemInput>()
    if (input.mode === 'SCORE') {
      for (const it of input.items) {
        if (itemsOf.has(it.criterionId)) throw invalid('Tiêu chí bị lặp trong phiếu')
        itemsOf.set(it.criterionId, it)
      }
      if (itemsOf.size !== criteria.length || criteria.some((c) => !itemsOf.has(c.id))) {
        throw invalid('Phiếu phải có đủ mọi tiêu chí của nội dung, mỗi tiêu chí một lần')
      }
    }

    return criteria.map((c): Line => {
      const max = c.maxScore.toNumber()
      const qty = new Map<string, number>()
      const it = itemsOf.get(c.id)
      if (it) {
        const ids = new Set(c.levels.map((l) => l.id))
        for (const l of it.levels) {
          if (!ids.has(l.levelId))
            throw invalid('Mức trừ không thuộc tiêu chí', { criterionId: c.id })
          if (qty.has(l.levelId)) throw invalid('Mức trừ bị lặp', { criterionId: c.id })
          qty.set(l.levelId, l.quantity)
        }
      }
      // Bản chụp gồm mọi mức của tiêu chí (số lượng 0 nếu không chọn) để sửa về sau không cần cấu hình.
      const details: EvaluationDetails = {
        levels: c.levels.map((l) => ({
          levelId: l.id,
          code: l.code,
          description: l.description,
          points: l.points.toNumber(),
          unit: l.unit,
          quantity: qty.get(l.id) ?? 0
        })),
        extra: it?.extra ? { points: it.extra.points, reason: it.extra.reason } : null
      }
      const { score, deduction } = criterionScore(max, details)
      return {
        criterionId: c.id,
        criterionName: c.name,
        maxScore: max,
        score,
        deduction,
        details,
        note: input.mode === 'SKIP' ? NO_VIOLATION_NOTE : null
      }
    })
  }

  async function save(
    actor: AuthUser,
    input: ScoringBatchInput
  ): Promise<{ status: 200 | 201; body: ScoringBatchResultDto }> {
    const prior = await existing(actor, input.batchId)
    if (prior) return prior

    const target = await loadTarget(prisma, input.categoryId, input.targetId)
    const lines = await buildLines(input)

    const images = 'images' in input && input.images ? input.images : []
    if (input.mode === 'SCORE') {
      const raw = lines.reduce((s, l) => s + rawDeduction(l.details), 0)
      if (raw > 0 && images.length < 1) {
        throw new HttpError(400, 'photos_required', 'Phiếu có điểm trừ phải kèm 1–3 ảnh')
      }
    }
    const now = clock.now()
    const keys = await savePhotos(storage, images, now)
    const source = input.mode === 'SCORE' ? 'MANUAL' : input.mode

    try {
      const rows = await prisma.$transaction(async (tx) => {
        await tx.scoringBatch.create({
          data: { id: input.batchId, scorerId: actor.id, createdAt: now }
        })
        await tx.evaluation.createMany({
          data: lines.map((l) => ({
            batchId: input.batchId,
            categoryId: target.categoryId,
            categoryName: target.categoryName,
            source,
            criterionId: l.criterionId,
            criterionName: l.criterionName,
            maxScore: l.maxScore,
            score: l.score,
            deduction: l.deduction,
            details: l.details as unknown as Prisma.InputJsonValue,
            note: l.note,
            photoKeys: keys,
            scorerId: actor.id,
            scorerName: actor.fullName,
            targetName: target.name,
            createdAt: now,
            ...targetColumns(target.kind, target.id)
          }))
        })
        return tx.evaluation.findMany({
          where: { batchId: input.batchId },
          include: evaluationInclude
        })
      })
      return { status: 201, body: await toResult(actor, input.batchId, rows) }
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
