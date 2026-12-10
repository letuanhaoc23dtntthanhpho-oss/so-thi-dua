import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  redFlagExportQuerySchema,
  redFlagSchema,
  redFlagTableQuerySchema,
  studentSearchQuerySchema
} from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { StudentService } from './students.service'

export function studentRoutes(deps: {
  students: StudentService
  clock: Clock
}): FastifyPluginAsync {
  const { students, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/admin/students',
      {
        schema: { querystring: studentSearchQuerySchema },
        preHandler: [requireCap('manageRedFlags')]
      },
      async (request) => students.search(request.query)
    )

    app.get(
      '/admin/students/red-flags',
      {
        schema: { querystring: redFlagTableQuerySchema },
        preHandler: [requireCap('manageRedFlags')]
      },
      async (request) => students.listTable(request.query)
    )

    app.get(
      '/admin/students/red-flags/export',
      {
        schema: { querystring: redFlagExportQuerySchema },
        preHandler: [requireCap('manageRedFlags')]
      },
      async (request, reply) =>
        sendXlsx(reply, {
          base: 'co-do',
          title: 'Học sinh Cờ đỏ',
          now: clock.now(),
          rows: await students.exportRows(request.query),
          columns: [
            { header: 'Họ tên', value: (s) => s.fullName, width: 30 },
            { header: 'Email', value: (s) => s.email, width: 32 },
            { header: 'Lớp', value: (s) => s.className, width: 14 }
          ]
        })
    )

    app.put(
      '/admin/students/:id/red-flag',
      {
        schema: { params: z.object({ id: z.string().uuid() }), body: redFlagSchema },
        preHandler: [requireCap('manageRedFlags')]
      },
      async (request) => students.setRedFlag(request.params.id, request.body.value)
    )
  }
}
