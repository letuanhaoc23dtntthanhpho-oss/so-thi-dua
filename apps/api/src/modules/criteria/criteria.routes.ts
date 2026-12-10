import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  criterionCreateSchema,
  criterionExportQuerySchema,
  criterionPatchSchema,
  criterionTableQuerySchema,
  type CriterionDto,
  type DeductionLevelDto
} from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { CriteriaService } from './criteria.service'

const idParams = z.object({ id: z.string().uuid() })

export function criteriaRoutes(deps: {
  criteria: CriteriaService
  clock: Clock
}): FastifyPluginAsync {
  const { criteria, clock } = deps
  const manage = [requireCap('manageCriteria')]
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/criteria/list',
      { schema: { querystring: criterionTableQuerySchema }, preHandler: manage },
      async (request) => criteria.listTable(request.query)
    )

    app.get(
      '/criteria/list/export',
      { schema: { querystring: criterionExportQuerySchema }, preHandler: manage },
      async (request, reply) => {
        const rows = (await criteria.exportRows(request.query)).flatMap(
          (c): { c: CriterionDto; level: DeductionLevelDto | null }[] =>
            c.levels.length === 0 ? [{ c, level: null }] : c.levels.map((level) => ({ c, level }))
        )
        return sendXlsx(reply, {
          base: 'tieu-chi',
          title: 'Tiêu chí chấm điểm',
          now: clock.now(),
          rows,
          columns: [
            { header: 'Tiêu chí', value: (r) => r.c.name, width: 40 },
            { header: 'Điểm tối đa', value: (r) => r.c.maxScore, width: 14 },
            { header: 'Mã mức', value: (r) => r.level?.code ?? null, width: 10 },
            { header: 'Nội dung vi phạm', value: (r) => r.level?.description ?? null, width: 50 },
            { header: 'Điểm trừ', value: (r) => r.level?.points ?? null, width: 10 },
            { header: 'Đơn vị', value: (r) => r.level?.unit ?? null, width: 10 }
          ]
        })
      }
    )

    app.post(
      '/criteria',
      { schema: { body: criterionCreateSchema }, preHandler: manage },
      async (request, reply) => reply.code(201).send(await criteria.create(request.body))
    )

    app.patch(
      '/criteria/:id',
      { schema: { params: idParams, body: criterionPatchSchema }, preHandler: manage },
      async (request) => criteria.update(request.params.id, request.body)
    )

    app.delete(
      '/criteria/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (request, reply) => {
        await criteria.remove(request.params.id, clock.now())
        return reply.code(204).send()
      }
    )
  }
}
