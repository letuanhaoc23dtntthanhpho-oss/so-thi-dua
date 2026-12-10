import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { scoresExportQuerySchema, scoresQuerySchema, vnDateTimeText } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import { createResultService } from './results.service'

const TAB_LABEL = { DORM: 'Kí túc', AREA: 'Khu vực', CLASS: 'Lớp học' } as const
const APPEAL_LABEL = {
  OPEN: 'Đang chờ xem lại',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Bị từ chối'
} as const

export function resultsRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  storage: ObjectStorage
}): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createResultService(deps)
    const pre = [requireCap('viewDisciplineSummary')]
    app.get(
      '/discipline/scores',
      { schema: { querystring: scoresQuerySchema }, preHandler: pre },
      async (req) => svc.list(req.user!, req.query)
    )
    app.get(
      '/discipline/scores/export',
      { schema: { querystring: scoresExportQuerySchema }, preHandler: pre },
      async (req, reply) => {
        const rows = await svc.exportRows(req.user!, req.query)
        const hideScorer = req.user!.role === 'STUDENT'
        return sendXlsx(reply, {
          base: 'diem-ne-nep',
          title: 'Điểm nề nếp',
          now: deps.clock.now(),
          rows,
          columns: [
            { header: 'Thời gian', value: (r) => vnDateTimeText(new Date(r.createdAt)), width: 20 },
            { header: 'Mục', value: (r) => TAB_LABEL[r.tab], width: 12 },
            { header: 'Đối tượng', value: (r) => r.targetName, width: 16 },
            { header: 'Lớp', value: (r) => r.className, width: 12 },
            { header: 'Tiêu chí', value: (r) => r.criterionName, width: 30 },
            { header: 'Điểm', value: (r) => r.score, width: 8 },
            { header: 'Tối đa', value: (r) => r.maxScore, width: 8 },
            { header: 'Ghi chú', value: (r) => r.note, width: 30 },
            { header: 'Người chấm', value: (r) => (hideScorer ? null : r.scorerName), width: 24 },
            {
              header: 'Đề nghị xem lại',
              value: (r) => (r.appeal ? APPEAL_LABEL[r.appeal.status] : null),
              width: 20
            }
          ]
        })
      }
    )
    app.get(
      '/discipline/scores/:id',
      { schema: { params: z.object({ id: z.string().uuid() }) }, preHandler: pre },
      async (req) => svc.detail(req.user!, req.params.id)
    )
  }
}
