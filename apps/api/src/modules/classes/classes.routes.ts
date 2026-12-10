import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  classCreateSchema,
  classExportQuerySchema,
  classListQuerySchema,
  classTableQuerySchema,
  classUpdateSchema,
  homeroomSchema,
  monitorSchema,
  teacherSearchQuerySchema
} from '@sotd/shared'
import { sendXlsx } from '../../lib/table'
import { requireActive, requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { ClassService } from './classes.service'

const idParams = z.object({ id: z.uuid() })

export function classesRoutes(deps: { classes: ClassService; clock: Clock }): FastifyPluginAsync {
  const { classes, clock } = deps

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const manage = [requireCap('manageOrg')]

    app.get(
      '/classes',
      { schema: { querystring: classListQuerySchema }, preHandler: [requireActive] },
      async (request) => classes.list(request.user!, request.query.includeDeleted === 'true')
    )

    app.get(
      '/teachers',
      { schema: { querystring: teacherSearchQuerySchema }, preHandler: manage },
      async (request) => classes.listTeachers(request.query)
    )

    app.get(
      '/classes/list',
      { schema: { querystring: classTableQuerySchema }, preHandler: [requireCap('approveUsers')] },
      async (request) => classes.listTable(request.user!, request.query)
    )

    app.get(
      '/classes/list/export',
      { schema: { querystring: classExportQuerySchema }, preHandler: [requireCap('approveUsers')] },
      async (request, reply) => {
        const rows = await classes.exportRows(request.user!, request.query)
        return sendXlsx(reply, {
          base: 'lop',
          title: 'Danh sách lớp',
          now: clock.now(),
          rows,
          columns: [
            { header: 'Tên lớp', value: (c) => c.name, width: 16 },
            { header: 'GVCN', value: (c) => c.homeroomTeacherName, width: 28 },
            { header: 'Lớp trưởng', value: (c) => c.monitorName, width: 28 },
            { header: 'Sĩ số', value: (c) => c.studentCount, width: 10 },
            {
              header: 'Trạng thái',
              value: (c) => (c.deletedAt ? 'Đã xóa' : 'Hoạt động'),
              width: 14
            }
          ]
        })
      }
    )
    app.post(
      '/classes',
      { schema: { body: classCreateSchema }, preHandler: manage },
      async (request, reply) => reply.code(201).send(await classes.create(request.body))
    )

    app.patch(
      '/classes/:id',
      { schema: { params: idParams, body: classUpdateSchema }, preHandler: manage },
      async (request) => classes.rename(request.params.id, request.body.name)
    )

    app.delete(
      '/classes/:id',
      { schema: { params: idParams }, preHandler: manage },
      async (request, reply) => {
        await classes.softDelete(request.user!, request.params.id)
        return reply.code(204).send()
      }
    )

    app.post(
      '/classes/:id/restore',
      { schema: { params: idParams }, preHandler: manage },
      async (request) => classes.restore(request.params.id)
    )

    app.put(
      '/classes/:id/homeroom',
      { schema: { params: idParams, body: homeroomSchema }, preHandler: manage },
      async (request) => classes.setHomeroom(request.params.id, request.body.teacherId)
    )

    app.get(
      '/classes/:id/delete-impact',
      { schema: { params: idParams }, preHandler: manage },
      async (request) => classes.deleteImpact(request.params.id)
    )

    app.get(
      '/classes/:id/students',
      { schema: { params: idParams }, preHandler: [requireCap('approveUsers')] },
      async (request) => classes.listStudents(request.user!, request.params.id)
    )

    app.put(
      '/classes/:id/monitor',
      {
        schema: { params: idParams, body: monitorSchema },
        preHandler: [requireCap('approveUsers')]
      },
      async (request) =>
        classes.setMonitor(request.user!, request.params.id, request.body.studentId)
    )
  }
}
