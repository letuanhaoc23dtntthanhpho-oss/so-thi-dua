import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  APPEAL_BLOCK_LABEL,
  APPEAL_SUBMITTER_LABEL,
  appealBlockOf,
  appealCreateSchema,
  appealPendingMessage,
  appealSubmitterKind,
  type AppealCreateInput,
  type AppealExistsDetails,
  type ResultAppealDto
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { requireCap, type AuthUser } from '../../plugins/auth'
import { latestAppealOf, resultInclude, toResultAppealDto } from '../results/results.service'
import { ownerClassIdOf } from '../results/scope'
import { savePhotos } from '../scoring/photos'
import type { AppealDeps } from './deps'
import { disciplineTeacherIds } from './recipients'

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: { code?: string } } | null
  return (
    err?.code === 'P2002' ||
    err?.cause?.code === '23505' ||
    /duplicate key|unique constraint/i.test(err?.message ?? '')
  )
}

function isForeignKeyViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } } | null
  return err?.code === 'P2003' || err?.cause?.code === '23503'
}

export function createAppealSubmitService(deps: AppealDeps) {
  const { prisma, clock, storage, notifier, logger } = deps

  async function dropEvidence(keys: string[]): Promise<void> {
    if (keys.length === 0) return
    await storage
      .deleteMany(keys)
      .catch((err) => logger.warn({ err, keys }, 'Không xóa được ảnh bằng chứng'))
  }

  function existsError(a: {
    id: string
    submitterKind: AppealExistsDetails['submitterKind']
    createdAt: Date
  }): HttpError {
    const details: AppealExistsDetails = {
      appealId: a.id,
      submitterKind: a.submitterKind,
      createdAt: a.createdAt.toISOString()
    }
    return new HttpError(
      409,
      'appeal_exists',
      appealPendingMessage(a.submitterKind, a.createdAt),
      details
    )
  }

  async function create(actor: AuthUser, input: AppealCreateInput): Promise<ResultAppealDto> {
    const now = clock.now()
    let keys: string[] = []
    let out
    try {
      out = await prisma.$transaction(async (tx) => {
        // Khóa dòng điểm: không đua với PATCH/duyệt đề nghị khác; đọc lại sau khi khóa.
        await tx.$queryRaw`SELECT id FROM "Evaluation" WHERE id = ${input.evaluationId}::uuid FOR UPDATE`
        const fresh = await tx.evaluation.findUnique({
          where: { id: input.evaluationId },
          include: resultInclude
        })
        if (!fresh) throw new HttpError(404, 'not_found', 'Không tìm thấy dòng điểm')
        const ownerId = ownerClassIdOf(fresh)
        const submitter = appealSubmitterKind(actor, ownerId)
        if (submitter === null) {
          throw new HttpError(
            403,
            'forbidden',
            'Chỉ GVCN hoặc Lớp trưởng của lớp này gửi được đề nghị'
          )
        }
        const latest = latestAppealOf(fresh.appeals)
        const block = appealBlockOf(
          {
            source: fresh.source,
            score: fresh.score.toNumber(),
            maxScore: fresh.maxScore.toNumber(),
            createdAt: fresh.createdAt
          },
          latest,
          now
        )
        if (block === 'pending' && latest) throw existsError(latest)
        if (block === 'window_closed') {
          throw new HttpError(409, 'appeal_window_closed', APPEAL_BLOCK_LABEL.window_closed)
        }
        if (block !== null) throw new HttpError(400, 'not_appealable', APPEAL_BLOCK_LABEL[block])
        keys = input.evidence ? await savePhotos(storage, [input.evidence], now, 'appeals') : []
        const appeal = await tx.appeal.create({
          data: {
            evaluationId: fresh.id,
            classId: ownerId,
            submittedById: actor.id,
            submittedByName: actor.fullName,
            submitterKind: submitter,
            reason: input.reason,
            evidenceKey: keys[0] ?? null,
            originalScore: fresh.score,
            createdAt: now
          },
          include: { resolvedBy: { select: { fullName: true } } }
        })
        return { row: fresh, owner: ownerId, kind: submitter, created: appeal }
      })
    } catch (e) {
      await dropEvidence(keys)
      if (isUniqueViolation(e)) {
        const open = await prisma.appeal.findFirst({
          where: { evaluationId: input.evaluationId, status: 'OPEN' }
        })
        if (open) throw existsError(open)
      }
      if (isForeignKeyViolation(e)) {
        throw new HttpError(404, 'not_found', 'Không tìm thấy dòng điểm')
      }
      throw e
    }

    const { row, owner, kind, created } = out

    // D-50: GV nề nếp + người chấm dòng đó; không tới Admin-level.
    const owned = owner
      ? await prisma.class.findUnique({ where: { id: owner }, select: { name: true } })
      : null
    const className = owned?.name ?? null
    const targetName = row.targetName
    const nn = (await disciplineTeacherIds(prisma)).filter((id) => id !== actor.id)
    await notifier.notify(nn, {
      type: 'appeal_new',
      appealId: created.id,
      submitterLabel: APPEAL_SUBMITTER_LABEL[kind],
      className,
      criterionName: row.criterionName,
      targetName
    })
    if (row.scorerId !== null && row.scorerId !== actor.id && !nn.includes(row.scorerId)) {
      await notifier.notify([row.scorerId], {
        type: 'appeal_on_scored_row',
        appealId: created.id,
        className,
        criterionName: row.criterionName,
        targetName
      })
    }
    return toResultAppealDto(created, actor)
  }

  async function withdraw(actor: AuthUser, id: string): Promise<void> {
    const a = await prisma.appeal.findUnique({ where: { id } })
    if (!a) throw new HttpError(404, 'not_found', 'Không tìm thấy đề nghị')
    const allowed =
      a.submittedById === actor.id ||
      (a.classId !== null && actor.homeroomClassIds.includes(a.classId))
    if (!allowed) throw new HttpError(403, 'forbidden', 'Bạn không có quyền rút đề nghị này')
    const { count } = await prisma.appeal.deleteMany({ where: { id, status: 'OPEN' } })
    if (count === 0) throw new HttpError(409, 'already_resolved', 'Đề nghị đã được xử lý')
    if (a.evidenceKey) await dropEvidence([a.evidenceKey])
  }

  return { create, withdraw }
}

export function appealSubmitRoutes(deps: AppealDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createAppealSubmitService(deps)
    const pre = [requireCap('submitAppeals')]
    app.post(
      '/appeals',
      { schema: { body: appealCreateSchema }, bodyLimit: 9 * 1024 * 1024, preHandler: pre },
      async (req, reply) => reply.code(201).send(await svc.create(req.user!, req.body))
    )
    app.delete(
      '/appeals/:id',
      { schema: { params: z.object({ id: z.string().uuid() }) }, preHandler: pre },
      async (req, reply) => {
        await svc.withdraw(req.user!, req.params.id)
        return reply.code(204).send()
      }
    )
  }
}
