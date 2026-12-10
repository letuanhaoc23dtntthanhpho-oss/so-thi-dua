import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  approvalChangesExportQuerySchema,
  approvalChangesQuerySchema,
  classChangeCreateSchema,
  vnDateTimeText,
  type ClassChangeDto
} from '@sotd/shared'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { ClassChangeService } from './class-change.service'

const idParams = z.object({ id: z.uuid() })
const STATUS_TEXT = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối' } as const

export function classChangeRoutes(deps: {
  classChanges: ClassChangeService
  clock: Clock
}): FastifyPluginAsync {
  const { classChanges, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const request = [requireCap('requestClassChange')]
    const decide = [requireCap('decideClassChanges')]

    app.get('/account/class-change', { preHandler: request }, async (req) =>
      classChanges.mine(req.user!)
    )
    app.post(
      '/account/class-change',
      { schema: { body: classChangeCreateSchema }, preHandler: request },
      async (req, reply) =>
        reply.code(201).send(await classChanges.create(req.user!, req.body.toClassId))
    )
    app.get(
      '/approvals/class-changes',
      { schema: { querystring: approvalChangesQuerySchema }, preHandler: decide },
      async (req) => classChanges.list(req.user!, req.query)
    )
    app.get(
      '/approvals/class-changes/export',
      { schema: { querystring: approvalChangesExportQuerySchema }, preHandler: decide },
      async (req, reply) =>
        sendXlsx<ClassChangeDto>(reply, {
          base: 'doi-lop',
          title: 'Đổi lớp',
          rows: await classChanges.listAll(req.user!, req.query),
          now: clock.now(),
          columns: [
            { header: 'Học sinh', value: (c) => c.student.fullName, width: 28 },
            { header: 'Email', value: (c) => c.student.email, width: 32 },
            { header: 'Lớp hiện tại', value: (c) => c.fromClass?.name ?? '', width: 14 },
            { header: 'Lớp xin chuyển', value: (c) => c.toClass.name, width: 16 },
            { header: 'Ngày gửi', value: (c) => vnDateTimeText(new Date(c.createdAt)), width: 20 },
            { header: 'Trạng thái', value: (c) => STATUS_TEXT[c.status], width: 14 }
          ]
        })
    )
    app.post(
      '/approvals/class-changes/:id/approve',
      { schema: { params: idParams }, preHandler: decide },
      async (req) => classChanges.approve(req.user!, req.params.id)
    )
    app.post(
      '/approvals/class-changes/:id/reject',
      { schema: { params: idParams }, preHandler: decide },
      async (req) => classChanges.reject(req.user!, req.params.id)
    )
  }
}
