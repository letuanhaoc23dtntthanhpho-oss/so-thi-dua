import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  disciplineTeacherExportQuerySchema,
  disciplineTeacherFlagSchema,
  disciplineTeacherSearchQuerySchema,
  disciplineTeacherTableQuerySchema
} from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { DisciplineTeacherService } from './discipline-teachers.service'

export function disciplineTeacherRoutes(deps: {
  disciplineTeachers: DisciplineTeacherService
  clock: Clock
}): FastifyPluginAsync {
  const { disciplineTeachers, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/admin/discipline-teachers',
      {
        schema: { querystring: disciplineTeacherSearchQuerySchema },
        preHandler: [requireCap('manageDisciplineTeachers')]
      },
      async (request) => disciplineTeachers.search(request.query)
    )

    app.get(
      '/admin/discipline-teachers/list',
      {
        schema: { querystring: disciplineTeacherTableQuerySchema },
        preHandler: [requireCap('manageDisciplineTeachers')]
      },
      async (request) => disciplineTeachers.listTable(request.query)
    )

    app.get(
      '/admin/discipline-teachers/list/export',
      {
        schema: { querystring: disciplineTeacherExportQuerySchema },
        preHandler: [requireCap('manageDisciplineTeachers')]
      },
      async (request, reply) =>
        sendXlsx(reply, {
          base: 'gv-ne-nep',
          title: 'Giáo viên phụ trách nề nếp',
          now: clock.now(),
          rows: await disciplineTeachers.exportRows(request.query),
          columns: [
            { header: 'Họ tên', value: (t) => t.fullName, width: 30 },
            { header: 'Email', value: (t) => t.email, width: 32 },
            { header: 'Tổ', value: (t) => t.departmentName, width: 20 }
          ]
        })
    )

    app.put(
      '/admin/discipline-teachers/:id',
      {
        schema: { params: z.object({ id: z.string().uuid() }), body: disciplineTeacherFlagSchema },
        preHandler: [requireCap('manageDisciplineTeachers')]
      },
      async (request) => disciplineTeachers.setFlag(request.params.id, request.body.value)
    )
  }
}
