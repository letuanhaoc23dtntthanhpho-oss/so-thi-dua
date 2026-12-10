import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  criterionCreateSchema,
  criterionExportQuerySchema,
  criterionTableQuerySchema,
  criterionUpdateSchema,
  ScoringTab
} from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { sendXlsx } from '../../lib/table'
import { requireAnyCap, requireCap } from '../../plugins/auth'
import type { CriteriaService } from './criteria.service'

const idParams = z.object({ id: z.string().uuid() })
const listQuery = z.object({ tab: z.enum(ScoringTab).optional() })

const TAB_LABEL = { DORM: 'Kí túc', AREA: 'Khu vực', CLASS: 'Lớp học' } as const

export function criteriaRoutes(deps: {
  criteria: CriteriaService
  clock: Clock
}): FastifyPluginAsync {
  const { criteria, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/criteria',
      {
        schema: { querystring: listQuery },
        preHandler: [requireAnyCap('score', 'manageCriteria', 'viewDisciplineSummary')]
      },
      async (request) => criteria.list(request.query.tab)
    )

    app.get(
      '/criteria/list',
      {
        schema: { querystring: criterionTableQuerySchema },
        preHandler: [requireCap('manageCriteria')]
      },
      async (request) => criteria.listTable(request.query)
    )

    app.get(
      '/criteria/list/export',
      {
        schema: { querystring: criterionExportQuerySchema },
        preHandler: [requireCap('manageCriteria')]
      },
      async (request, reply) =>
        sendXlsx(reply, {
          base: 'tieu-chi',
          title: 'Tiêu chí chấm điểm',
          now: clock.now(),
          rows: await criteria.exportRows(request.query),
          columns: [
            { header: 'Mục', value: (c) => TAB_LABEL[c.tab], width: 14 },
            { header: 'Tên tiêu chí', value: (c) => c.name, width: 48 },
            { header: 'Điểm tối đa', value: (c) => c.maxScore, width: 14 }
          ]
        })
    )

    app.post(
      '/criteria',
      { schema: { body: criterionCreateSchema }, preHandler: [requireCap('manageCriteria')] },
      async (request, reply) => reply.code(201).send(await criteria.create(request.body))
    )

    app.patch(
      '/criteria/:id',
      {
        schema: { params: idParams, body: criterionUpdateSchema },
        preHandler: [requireCap('manageCriteria')]
      },
      async (request) => criteria.update(request.params.id, request.body)
    )

    app.delete(
      '/criteria/:id',
      { schema: { params: idParams }, preHandler: [requireCap('manageCriteria')] },
      async (request, reply) => {
        await criteria.remove(request.params.id)
        return reply.code(204).send()
      }
    )
  }
}
