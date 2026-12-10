import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  categoryCreateSchema,
  categoryExportQuerySchema,
  categoryListQuerySchema,
  categoryPatchSchema,
  targetCreateSchema,
  targetExportQuerySchema,
  targetListQuerySchema,
  targetPatchSchema,
  type TargetKind
} from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { sendXlsx } from '../../lib/table'
import { requireAnyCap, requireCap } from '../../plugins/auth'
import type { CriteriaService } from '../criteria/criteria.service'
import type { ScoringConfigService } from './scoring-config.service'

const idParams = z.object({ id: z.string().uuid() })
const KIND_LABEL: Record<TargetKind, string> = { CLASS: 'Theo lớp', CUSTOM: 'Danh sách riêng' }

export function scoringConfigRoutes(deps: {
  config: ScoringConfigService
  criteria: CriteriaService
  clock: Clock
}): FastifyPluginAsync {
  const { config, criteria, clock } = deps
  const manage = [requireCap('manageCriteria')]
  const view = [requireAnyCap('score', 'viewDisciplineSummary', 'manageCriteria')]

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get('/scoring/categories', { preHandler: view }, async () => config.listCategories())
    app.get(
      '/scoring/categories/list',
      { schema: { querystring: categoryListQuerySchema }, preHandler: manage },
      async (req) => config.listCategoriesTable(req.query)
    )
    app.get(
      '/scoring/categories/list/export',
      { schema: { querystring: categoryExportQuerySchema }, preHandler: manage },
      async (req, reply) => {
        const { items } = await config.listCategoriesTable(req.query)
        return sendXlsx(reply, {
          base: 'noi-dung-cham',
          title: 'Nội dung chấm',
          now: clock.now(),
          rows: items,
          columns: [
            { header: 'Tên nội dung', value: (c) => c.name, width: 30 },
            { header: 'Kiểu đối tượng', value: (c) => KIND_LABEL[c.targetKind], width: 18 },
            { header: 'Số đối tượng', value: (c) => c.targetCount, width: 14 },
            { header: 'Số tiêu chí', value: (c) => c.criterionCount, width: 12 }
          ]
        })
      }
    )
    app.post(
      '/scoring/categories',
      { schema: { body: categoryCreateSchema }, preHandler: manage },
      async (req, reply) => reply.code(201).send(await config.createCategory(req.body))
    )
    app.patch(
      '/scoring/categories/:id',
      { schema: { params: idParams, body: categoryPatchSchema }, preHandler: manage },
      async (req) => config.updateCategory(req.params.id, req.body)
    )
    app.delete(
      '/scoring/categories/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (req, reply) => {
        await config.removeCategory(req.params.id, clock.now())
        return reply.code(204).send()
      }
    )
    app.get(
      '/scoring/categories/:id/criteria',
      { schema: { params: idParams }, preHandler: view },
      async (req) => criteria.listByCategory(req.params.id)
    )

    app.get(
      '/scoring/targets/list',
      { schema: { querystring: targetListQuerySchema }, preHandler: manage },
      async (req) => config.listTargetsTable(req.query)
    )
    app.get(
      '/scoring/targets/list/export',
      { schema: { querystring: targetExportQuerySchema }, preHandler: manage },
      async (req, reply) => {
        const { items } = await config.listTargetsTable(req.query)
        return sendXlsx(reply, {
          base: 'doi-tuong-cham',
          title: 'Đối tượng chấm',
          now: clock.now(),
          rows: items,
          columns: [
            { header: 'Tên đối tượng', value: (t) => t.name, width: 28 },
            { header: 'Lớp phụ trách', value: (t) => t.className ?? '', width: 16 },
            { header: 'Chấm điểm', value: (t) => (t.scoringEnabled ? 'Có' : 'Không'), width: 12 }
          ]
        })
      }
    )
    app.post(
      '/scoring/targets',
      { schema: { body: targetCreateSchema }, preHandler: manage },
      async (req, reply) => reply.code(201).send(await config.createTarget(req.body))
    )
    app.patch(
      '/scoring/targets/:id',
      { schema: { params: idParams, body: targetPatchSchema }, preHandler: manage },
      async (req) => config.updateTarget(req.params.id, req.body)
    )
    app.delete(
      '/scoring/targets/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (req, reply) => {
        await config.removeTarget(req.params.id, clock.now())
        return reply.code(204).send()
      }
    )
  }
}
