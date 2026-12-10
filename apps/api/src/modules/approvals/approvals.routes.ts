import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  ROLE_LABEL,
  approvalUsersExportQuerySchema,
  approvalUsersQuerySchema,
  vnDateTimeText,
  type ApprovalUserDto
} from '@sotd/shared'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { UserApprovalService } from './user-approvals.service'

const STATUS_LABEL = { PENDING: 'Chờ duyệt', REJECTED: 'Bị từ chối' } as const

const idParams = z.object({ id: z.string().uuid() })

export function approvalsRoutes(deps: {
  users: UserApprovalService
  clock: Clock
}): FastifyPluginAsync {
  const { users, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/approvals/users',
      {
        schema: { querystring: approvalUsersQuerySchema },
        preHandler: [requireCap('approveUsers')]
      },
      async (request) => users.list(request.user!, request.query)
    )
    app.get(
      '/approvals/users/export',
      {
        schema: { querystring: approvalUsersExportQuerySchema },
        preHandler: [requireCap('approveUsers')]
      },
      async (request, reply) =>
        sendXlsx<ApprovalUserDto>(reply, {
          base: 'duyet-tai-khoan',
          title: 'Duyệt tài khoản',
          rows: await users.listAll(request.user!, request.query),
          now: clock.now(),
          columns: [
            { header: 'Họ tên', value: (u) => u.fullName, width: 28 },
            { header: 'Email', value: (u) => u.email, width: 32 },
            { header: 'Vai trò', value: (u) => ROLE_LABEL[u.role], width: 18 },
            { header: 'Lớp', value: (u) => u.className ?? '', width: 12 },
            { header: 'Tổ', value: (u) => u.department?.name ?? '', width: 18 },
            {
              header: 'Ngày đăng ký',
              value: (u) => vnDateTimeText(new Date(u.createdAt)),
              width: 20
            },
            {
              header: 'Trạng thái',
              value: (u) => STATUS_LABEL[u.status as 'PENDING' | 'REJECTED'] ?? u.status,
              width: 14
            }
          ]
        })
    )
    app.post(
      '/approvals/users/:id/approve',
      { schema: { params: idParams }, preHandler: [requireCap('approveUsers')] },
      async (request) => users.approve(request.user!, request.params.id)
    )
    app.post(
      '/approvals/users/:id/reject',
      { schema: { params: idParams }, preHandler: [requireCap('approveUsers')] },
      async (request) => users.reject(request.user!, request.params.id)
    )
  }
}
