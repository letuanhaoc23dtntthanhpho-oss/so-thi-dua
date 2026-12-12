import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  timetableClassSaveSchema,
  timetableQuerySchema,
  timetableSchoolQuerySchema,
  timetableSchoolSaveSchema
} from '@sotd/shared'
import { requireCap } from '../../plugins/auth'
import type { PrismaClient } from '../../lib/prisma'
import type { Clock } from '../../lib/clock'
import type { Notifier } from '../push/notifier'
import { createTimetableService } from './timetable.service'

const classParams = z.object({ classId: z.uuid() })

export function timetableRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}): FastifyPluginAsync {
  const timetable = createTimetableService(deps)

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/timetable',
      { schema: { querystring: timetableQuerySchema }, preHandler: [requireCap('viewAcademics')] },
      async (request) => timetable.get(request.user!, request.query)
    )

    app.get(
      '/timetable/school',
      { schema: { querystring: timetableSchoolQuerySchema }, preHandler: [requireCap('isAdmin')] },
      async (request) => timetable.school(request.query)
    )

    app.put(
      '/timetable/school',
      { schema: { body: timetableSchoolSaveSchema }, preHandler: [requireCap('isAdmin')] },
      async (request) => timetable.saveSchool(request.user!, request.body)
    )

    app.put(
      '/timetable/classes/:classId',
      {
        schema: { params: classParams, body: timetableClassSaveSchema },
        preHandler: [requireCap('isAdmin')]
      },
      async (request) => timetable.save(request.user!, request.params.classId, request.body)
    )

    app.get('/timetable/teachers', { preHandler: [requireCap('isAdmin')] }, async () =>
      timetable.teachers()
    )
  }
}
