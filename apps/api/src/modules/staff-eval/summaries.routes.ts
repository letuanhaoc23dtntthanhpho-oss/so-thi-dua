import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import type { SummaryDecideInput } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import { requireAnyCap, requireCap } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { Notifier } from '../push/notifier'
import {
  buildMonthWorkbook,
  buildSummaryWorkbook,
  loadMonthExport,
  monthFileName,
  summaryFileName,
  XLSX_MIME
} from './export'
import {
  decideBodySchema,
  exportMonthQuerySchema,
  exportSummaryQuerySchema,
  periodParamsSchema,
  periodSettingBodySchema,
  personParamsSchema,
  selfRankBodySchema,
  summariesQuerySchema,
  undecideBodySchema,
  yearQuerySchema
} from './summaries.schemas'
import { createSummariesService } from './summaries.service'

// Xếp loại quý, năm, chỉ tiêu, xuất Excel (D-126).
export function summaryRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}): FastifyPluginAsync {
  const svc = createSummariesService(deps)
  const cfg = (r: FastifyRequest): boolean => capabilitiesOf(r.user!).manageStaffEvalConfig

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const review = [requireCap('reviewStaff')]
    const approve = [requireCap('approveStaffEval')]
    const self = [requireCap('selfEvaluate')]

    app.get(
      '/staff-eval/summaries',
      { schema: { querystring: summariesQuerySchema }, preHandler: review },
      async (r) => svc.list(r.user!, cfg(r), r.query)
    )
    app.get(
      '/staff-eval/summaries/mine',
      { schema: { querystring: yearQuerySchema }, preHandler: self },
      async (r) => svc.mine(r.user!, r.query.year)
    )
    app.get(
      '/staff-eval/summaries/person/:userId',
      {
        schema: { params: personParamsSchema, querystring: yearQuerySchema },
        preHandler: [requireAnyCap('reviewStaff', 'selfEvaluate')]
      },
      async (r) => svc.person(r.user!, cfg(r), r.params.userId, r.query.year)
    )
    app.put(
      '/staff-eval/summaries/self',
      { schema: { body: selfRankBodySchema }, preHandler: self },
      async (r, reply) => {
        await svc.putSelf(r.user!, r.body)
        return reply.code(204).send()
      }
    )
    app.post(
      '/staff-eval/summaries/decide',
      { schema: { body: decideBodySchema }, preHandler: approve },
      async (r, reply) => {
        await svc.decide(r.user!, cfg(r), r.body as SummaryDecideInput)
        return reply.code(204).send()
      }
    )
    app.post(
      '/staff-eval/summaries/undecide',
      { schema: { body: undecideBodySchema }, preHandler: approve },
      async (r, reply) => {
        await svc.undecide(r.user!, cfg(r), r.body)
        return reply.code(204).send()
      }
    )
    app.put(
      '/staff-eval/periods/:period',
      {
        schema: { params: periodParamsSchema, body: periodSettingBodySchema },
        preHandler: approve
      },
      async (r, reply) => {
        await svc.putPeriod(r.params.period, r.body)
        return reply.code(204).send()
      }
    )

    const sendXlsx = (reply: import('fastify').FastifyReply, name: string, buf: Buffer) =>
      reply
        .header('content-type', XLSX_MIME)
        .header('content-disposition', `attachment; filename="${name}"`)
        .header('cache-control', 'no-store')
        .send(buf)

    app.get(
      '/staff-eval/export/month',
      { schema: { querystring: exportMonthQuerySchema }, preHandler: review },
      async (r, reply) => {
        const rows = await loadMonthExport(deps, r.user!, cfg(r), r.query)
        return sendXlsx(
          reply,
          monthFileName(r.query.month),
          await buildMonthWorkbook(r.query.month, rows)
        )
      }
    )
    app.get(
      '/staff-eval/export/summary',
      { schema: { querystring: exportSummaryQuerySchema }, preHandler: review },
      async (r, reply) => {
        const dto = await svc.list(r.user!, cfg(r), r.query)
        return sendXlsx(reply, summaryFileName(r.query.period), await buildSummaryWorkbook(dto))
      }
    )
  }
}
