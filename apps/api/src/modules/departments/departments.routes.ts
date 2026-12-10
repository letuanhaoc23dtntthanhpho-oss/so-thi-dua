import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  departmentCreateSchema,
  departmentListQuerySchema,
  departmentLeaderSchema,
  departmentMembersExportQuerySchema,
  departmentMembersQuerySchema,
  departmentMemberSchema,
  departmentUpdateSchema,
  teacherSearchQuerySchema,
  type DepartmentMemberDto
} from '@sotd/shared'
import { assertExportSize, sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { DepartmentService } from './departments.service'

const idParams = z.object({ id: z.string().uuid() })
const memberParams = z.object({ id: z.string().uuid(), userId: z.string().uuid() })

export function departmentRoutes(deps: {
  departments: DepartmentService
  clock: Clock
}): FastifyPluginAsync {
  const { departments, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const admin = [requireCap('manageOrg')]
    const lead = [requireCap('manageDepartment')]

    app.get('/departments', { preHandler: admin }, () => departments.list())
    app.get(
      '/departments/list',
      { schema: { querystring: departmentListQuerySchema }, preHandler: admin },
      (request) => departments.listPaged(request.query)
    )
    app.get(
      '/departments/list/export',
      {
        schema: { querystring: departmentListQuerySchema.omit({ page: true, pageSize: true }) },
        preHandler: admin
      },
      async (request, reply) => {
        assertExportSize(await departments.count(request.query))
        const rows = await departments.listAll(request.query)
        return sendXlsx(reply, {
          base: 'to-chuyen-mon',
          title: 'Danh sách Tổ',
          now: clock.now(),
          rows,
          columns: [
            { header: 'Tên Tổ', value: (r) => r.name, width: 28 },
            { header: 'Tổ trưởng', value: (r) => r.leaderName ?? '', width: 28 },
            { header: 'Số giáo viên', value: (r) => r.memberCount, width: 14 }
          ]
        })
      }
    )
    app.get('/departments/mine', { preHandler: lead }, (request) => departments.mine(request.user!))
    app.get(
      '/departments/mine/members',
      { schema: { querystring: departmentMembersQuerySchema }, preHandler: lead },
      (request) => departments.mineMembers(request.user!, request.query)
    )
    app.get(
      '/departments/mine/members/export',
      { schema: { querystring: departmentMembersExportQuerySchema }, preHandler: lead },
      async (request, reply) =>
        sendXlsx<DepartmentMemberDto>(reply, {
          base: 'to-cua-toi',
          title: 'Tổ của tôi',
          rows: await departments.mineMembersAll(request.user!, request.query),
          now: clock.now(),
          columns: [
            { header: 'Họ tên', value: (m) => m.fullName, width: 28 },
            { header: 'Email', value: (m) => m.email, width: 32 },
            {
              header: 'Chức vụ',
              value: (m) => (m.isLeader ? 'Tổ trưởng' : 'Thành viên'),
              width: 14
            }
          ]
        })
    )
    app.get('/departments/:id', { schema: { params: idParams }, preHandler: admin }, (request) =>
      departments.get(request.params.id)
    )
    app.post(
      '/departments',
      { schema: { body: departmentCreateSchema }, preHandler: admin },
      async (request, reply) => {
        reply.code(201)
        return departments.create(request.body)
      }
    )
    app.patch(
      '/departments/:id',
      { schema: { params: idParams, body: departmentUpdateSchema }, preHandler: admin },
      (request) => departments.update(request.params.id, request.body)
    )
    app.delete(
      '/departments/:id',
      { schema: { params: idParams }, preHandler: admin },
      async (request, reply) => {
        await departments.remove(request.params.id)
        return reply.code(204).send()
      }
    )
    app.put(
      '/departments/:id/leader',
      { schema: { params: idParams, body: departmentLeaderSchema }, preHandler: admin },
      (request) => departments.setLeader(request.params.id, request.body.userId)
    )
    app.post(
      '/departments/:id/members',
      { schema: { params: idParams, body: departmentMemberSchema }, preHandler: lead },
      async (request, reply) => {
        await departments.addMember(request.user!, request.params.id, request.body.userId)
        return reply.code(201).send({ ok: true })
      }
    )
    app.delete(
      '/departments/:id/members/:userId',
      { schema: { params: memberParams }, preHandler: lead },
      async (request, reply) => {
        await departments.removeMember(request.user!, request.params.id, request.params.userId)
        return reply.code(204).send()
      }
    )
    app.get(
      '/teachers',
      { schema: { querystring: teacherSearchQuerySchema }, preHandler: lead },
      (request) => departments.listTeachers(request.query)
    )
  }
}
