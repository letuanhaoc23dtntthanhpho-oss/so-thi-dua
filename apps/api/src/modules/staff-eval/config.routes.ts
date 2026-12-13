import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  departmentSaveSchema,
  jobPositionSaveSchema,
  pageQuerySchema,
  staffEvalSettingSchema,
  staffMemberSaveSchema,
  workItemSaveSchema
} from '@sotd/shared'
import { requireAnyCap, requireCap } from '../../plugins/auth'
import type { StaffEvalConfigService } from './config.service'

const idParams = z.object({ id: z.uuid() })
const userParams = z.object({ userId: z.uuid() })
const workItemsQuery = z.object({ positionId: z.uuid().optional() })
const membersQuery = pageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  departmentId: z.uuid().optional(),
  positionId: z.uuid().optional(),
  /** `missing=1`: chưa có tổ hoặc chưa có vị trí. */
  missing: z
    .enum(['1', 'true', '0', 'false'])
    .optional()
    .transform((v) => v === '1' || v === 'true')
})

/** Cấu hình đánh giá nhân sự (D-125): tổ, vị trí, danh mục việc, nhân sự, hạn. */
export function staffEvalConfigRoutes(deps: {
  config: StaffEvalConfigService
}): FastifyPluginAsync {
  const { config } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const manage = [requireCap('manageStaffEvalConfig')]
    const readCatalog = [
      requireAnyCap('selfEvaluate', 'reviewStaff', 'approveStaffEval', 'manageStaffEvalConfig')
    ]

    app.get('/staff-eval/config', { preHandler: manage }, async () => config.getConfig())
    app.put(
      '/staff-eval/setting',
      { schema: { body: staffEvalSettingSchema }, preHandler: manage },
      async (request) => config.saveSetting(request.body)
    )

    app.post(
      '/staff-eval/departments',
      { schema: { body: departmentSaveSchema }, preHandler: manage },
      async (request, reply) =>
        reply.code(201).send(await config.createDepartment(request.user!, request.body))
    )
    app.patch(
      '/staff-eval/departments/:id',
      { schema: { params: idParams, body: departmentSaveSchema }, preHandler: manage },
      async (request) => config.updateDepartment(request.user!, request.params.id, request.body)
    )
    app.delete(
      '/staff-eval/departments/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (request, reply) => {
        await config.deleteDepartment(request.params.id)
        return reply.code(204).send()
      }
    )

    app.get('/staff-eval/positions', { preHandler: readCatalog }, async () =>
      config.listPositions()
    )
    app.post(
      '/staff-eval/positions',
      { schema: { body: jobPositionSaveSchema }, preHandler: manage },
      async (request, reply) => reply.code(201).send(await config.createPosition(request.body))
    )
    app.patch(
      '/staff-eval/positions/:id',
      { schema: { params: idParams, body: jobPositionSaveSchema }, preHandler: manage },
      async (request) => config.updatePosition(request.params.id, request.body)
    )
    app.delete(
      '/staff-eval/positions/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (request, reply) => {
        await config.deletePosition(request.params.id)
        return reply.code(204).send()
      }
    )

    app.get(
      '/staff-eval/work-items',
      { schema: { querystring: workItemsQuery }, preHandler: readCatalog },
      async (request) => config.listWorkItems(request.query.positionId)
    )
    app.post(
      '/staff-eval/work-items',
      { schema: { body: workItemSaveSchema }, preHandler: manage },
      async (request, reply) => reply.code(201).send(await config.createWorkItem(request.body))
    )
    app.patch(
      '/staff-eval/work-items/:id',
      { schema: { params: idParams, body: workItemSaveSchema }, preHandler: manage },
      async (request) => config.updateWorkItem(request.params.id, request.body)
    )
    app.delete(
      '/staff-eval/work-items/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (request, reply) => {
        await config.deleteWorkItem(request.params.id)
        return reply.code(204).send()
      }
    )

    app.get(
      '/staff-eval/members',
      { schema: { querystring: membersQuery }, preHandler: manage },
      async (request) => config.listMembers(request.query)
    )
    app.put(
      '/staff-eval/members/:userId',
      { schema: { params: userParams, body: staffMemberSaveSchema }, preHandler: manage },
      async (request) => config.saveMember(request.user!, request.params.userId, request.body)
    )
  }
}
