import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  announcementCreateSchema,
  announcementExportQuerySchema,
  announcementListQuerySchema,
  announcementUpdateSchema,
  PRIORITY_LABEL
} from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import { createAnnouncementService } from './announcements.service'

export function announcementsRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createAnnouncementService(deps)
    const params = z.object({ id: z.string().uuid() })
    const view = [requireCap('viewAcademics')]
    const manage = [requireCap('manageAcademics')]

    app.get(
      '/announcements',
      { schema: { querystring: announcementListQuerySchema }, preHandler: view },
      async (req) => svc.list(req.user!, req.query)
    )
    app.get(
      '/announcements/export',
      { schema: { querystring: announcementExportQuerySchema }, preHandler: manage },
      async (req, reply) => {
        const rows = await svc.exportRows(req.user!, req.query)
        const vn = (iso: string) => {
          const v = new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString()
          return `${v.slice(11, 16)} ${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`
        }
        return sendXlsx(reply, {
          base: 'thong-bao',
          title: 'Thông báo',
          rows,
          now: deps.clock.now(),
          columns: [
            { header: 'Tiêu đề', value: (a) => a.title, width: 36 },
            { header: 'Nội dung', value: (a) => a.body, width: 60 },
            {
              header: 'Phạm vi',
              value: (a) => (a.className ? `Lớp ${a.className}` : 'Cả trường'),
              width: 14
            },
            { header: 'Người đăng', value: (a) => a.authorName, width: 22 },
            { header: 'Thời gian', value: (a) => vn(a.createdAt), width: 18 },
            { header: 'Ghim', value: (a) => (a.pinned ? 'Có' : ''), width: 8 },
            { header: 'Mức độ', value: (a) => PRIORITY_LABEL[a.priority], width: 14 }
          ]
        })
      }
    )
    app.post(
      '/announcements/:id/read',
      { schema: { params }, preHandler: view },
      async (req, reply) => {
        await svc.markRead(req.user!, req.params.id)
        return reply.code(204).send()
      }
    )
    app.post(
      '/announcements',
      { schema: { body: announcementCreateSchema }, preHandler: manage },
      async (req, reply) => reply.code(201).send(await svc.create(req.user!, req.body))
    )
    app.post('/announcements/read-all', { preHandler: view }, async (req, reply) => {
      await svc.readAll(req.user!)
      return reply.code(204).send()
    })
    app.patch(
      '/announcements/:id',
      { schema: { params, body: announcementUpdateSchema }, preHandler: manage },
      async (req) => svc.update(req.user!, req.params.id, req.body)
    )
    app.delete(
      '/announcements/:id',
      { schema: { params }, preHandler: manage },
      async (req, reply) => {
        await svc.remove(req.user!, req.params.id)
        return reply.code(204).send()
      }
    )
  }
}
