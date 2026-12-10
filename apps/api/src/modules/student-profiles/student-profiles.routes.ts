import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { studentProfileSchema } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { sendXlsx } from '../../lib/table'
import { requireActive, requireCap } from '../../plugins/auth'
import type { StudentProfileService } from './student-profiles.service'

const idParams = z.object({ id: z.uuid() })

export function studentProfileRoutes(deps: {
  profiles: StudentProfileService
  clock: Clock
}): FastifyPluginAsync {
  const { profiles, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const pre = [requireCap('viewStudentProfiles')]

    app.get(
      '/students/:id/profile',
      { schema: { params: idParams }, preHandler: pre },
      async (request, reply) => reply.send(await profiles.get(request.user!, request.params.id))
    )

    app.put(
      '/students/:id/profile',
      { schema: { params: idParams, body: studentProfileSchema }, preHandler: pre },
      async (request) => profiles.put(request.user!, request.params.id, request.body)
    )

    app.get('/account/profile', { preHandler: [requireActive] }, async (request, reply) =>
      reply.send(await profiles.mine(request.user!))
    )

    app.get(
      '/classes/:id/students/export',
      { schema: { params: idParams }, preHandler: pre },
      async (request, reply) => {
        const { className, rows } = await profiles.exportClass(request.user!, request.params.id)
        return sendXlsx(reply, {
          base: `ho-so-hoc-sinh-${className}`,
          title: `Hồ sơ học sinh ${className}`,
          now: clock.now(),
          rows,
          columns: [
            { header: 'Họ tên', value: (r) => r.fullName, width: 28 },
            { header: 'Email', value: (r) => r.email, width: 32 },
            { header: 'Giới tính', value: (r) => r.gender, width: 10 },
            { header: 'Ngày sinh', value: (r) => r.dateOfBirth, width: 14 },
            { header: 'Dân tộc', value: (r) => r.ethnicity, width: 14 },
            { header: 'Số CCCD', value: (r) => r.nationalId, width: 16 },
            { header: 'SĐT học sinh', value: (r) => r.phone, width: 14 },
            { header: 'SĐT phụ huynh', value: (r) => r.parentPhone, width: 14 }
          ]
        })
      }
    )
  }
}
