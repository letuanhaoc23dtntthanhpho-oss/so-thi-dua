import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import { requireCap } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import {
  appealCreateSchema,
  appealIdParams,
  appealListQuerySchema,
  appealResolveSchema
} from './appeals.schemas'
import { createAppealsService } from './appeals.service'

// Kiến nghị về kết quả đánh giá (D-126).
export function staffEvalAppealRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}): FastifyPluginAsync {
  const svc = createAppealsService(deps)
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get('/staff-eval/appeals/mine', { preHandler: [requireCap('selfEvaluate')] }, async (r) =>
      svc.mine(r.user!)
    )

    app.post(
      '/staff-eval/appeals',
      { schema: { body: appealCreateSchema }, preHandler: [requireCap('selfEvaluate')] },
      async (r, reply) => reply.code(201).send(await svc.create(r.user!, r.body))
    )

    app.get(
      '/staff-eval/appeals',
      {
        schema: { querystring: appealListQuerySchema },
        preHandler: [requireCap('approveStaffEval')]
      },
      async (r) => svc.list(r.query)
    )

    app.post(
      '/staff-eval/appeals/:id/resolve',
      {
        schema: { params: appealIdParams, body: appealResolveSchema },
        preHandler: [requireCap('approveStaffEval')]
      },
      async (r) => svc.resolve(r.user!, r.params.id, r.body)
    )
  }
}
