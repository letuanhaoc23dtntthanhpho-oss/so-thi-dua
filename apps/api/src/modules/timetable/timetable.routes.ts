import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { timetableQuerySchema, timetableSaveSchema } from '@sotd/shared'
import { requireCap } from '../../plugins/auth'
import type { PrismaClient } from '../../lib/prisma'
import { createTimetableService } from './timetable.service'

const classParams = z.object({ classId: z.uuid() })

export function timetableRoutes(deps: { prisma: PrismaClient }): FastifyPluginAsync {
  const timetable = createTimetableService(deps)

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/timetable',
      { schema: { querystring: timetableQuerySchema }, preHandler: [requireCap('viewAcademics')] },
      async (request) => timetable.get(request.user!, request.query)
    )

    app.put(
      '/timetable/classes/:classId',
      {
        schema: { params: classParams, body: timetableSaveSchema },
        preHandler: [requireCap('isAdmin')]
      },
      async (request) => timetable.save(request.params.classId, request.body)
    )

    app.get('/timetable/teachers', { preHandler: [requireCap('isAdmin')] }, async () =>
      timetable.teachers()
    )
  }
}
