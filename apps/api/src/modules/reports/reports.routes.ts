import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { weeklyReportQuerySchema } from '@sotd/shared'
import { requireCap } from '../../plugins/auth'
import { loadReportDetails } from './details'
import { buildWeeklyReportWorkbook, reportFileName } from './excel'
import { createReportService, type ReportDeps } from './reports.service'

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function reportsRoutes(deps: ReportDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createReportService(deps)
    const pre = [requireCap('viewDisciplineSummary')]
    app.get('/reports/weeks', { preHandler: pre }, async () => svc.weeks())
    app.get(
      '/reports/weekly',
      { schema: { querystring: weeklyReportQuerySchema }, preHandler: pre },
      async (req) => svc.weekly(req.query.weekStart)
    )
    app.get(
      '/reports/weekly/export',
      { schema: { querystring: weeklyReportQuerySchema }, preHandler: pre },
      async (req, reply) => {
        const { weekStart } = req.query
        const report = await svc.weekly(weekStart)
        const details = await loadReportDetails(deps.prisma, weekStart, req.user!)
        const buf = await buildWeeklyReportWorkbook(report, details)
        return reply
          .header('content-type', XLSX_MIME)
          .header('content-disposition', `attachment; filename="${reportFileName(weekStart)}"`)
          .header('cache-control', 'no-store')
          .send(buf)
      }
    )
  }
}
