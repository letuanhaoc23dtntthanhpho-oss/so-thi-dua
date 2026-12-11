import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  ROLE_LABEL,
  adminUserRoleSchema,
  adminUsersExportQuerySchema,
  adminUsersQuerySchema,
  vnDateTimeText,
  type AdminUserDto
} from '@sotd/shared'
import { sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { AdminUserService } from './admin-users.service'

const params = z.object({ id: z.string().uuid() })

const STATUS_TEXT: Record<AdminUserDto['status'], string> = {
  UNVERIFIED: 'Chưa xác minh email',
  PENDING: 'Chờ duyệt',
  ACTIVE: 'Đang hoạt động',
  REJECTED: 'Bị từ chối'
}
function accountStatusText(u: AdminUserDto): string {
  if (u.deletedAt) return 'Đã xóa'
  if (u.lockedAt) return 'Bị khóa'
  return STATUS_TEXT[u.status]
}

export function adminUserRoutes(deps: {
  adminUsers: AdminUserService
  clock: Clock
}): FastifyPluginAsync {
  const { adminUsers, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const pre = { preHandler: [requireCap('manageOrg')] }

    app.get(
      '/admin/users',
      { schema: { querystring: adminUsersQuerySchema }, ...pre },
      async (request) => adminUsers.list(request.query)
    )
    app.get(
      '/admin/users/export',
      { schema: { querystring: adminUsersExportQuerySchema }, ...pre },
      async (request, reply) =>
        sendXlsx<AdminUserDto>(reply, {
          base: 'tai-khoan',
          title: 'Tài khoản',
          rows: await adminUsers.listAll(request.query),
          now: clock.now(),
          columns: [
            { header: 'Họ tên', value: (u) => u.fullName, width: 28 },
            { header: 'Email', value: (u) => u.email, width: 32 },
            { header: 'Vai trò', value: (u) => ROLE_LABEL[u.role], width: 18 },
            { header: 'Lớp', value: (u) => u.className ?? '', width: 12 },
            { header: 'Trạng thái', value: (u) => accountStatusText(u), width: 18 },
            { header: 'Đăng nhập Google', value: (u) => (u.googleLinked ? 'Có' : ''), width: 18 },
            { header: 'Ngày tạo', value: (u) => vnDateTimeText(new Date(u.createdAt)), width: 20 }
          ]
        })
    )
    app.put(
      '/admin/users/:id/role',
      { schema: { params, body: adminUserRoleSchema }, ...pre },
      async (request) => adminUsers.setRole(request.user!, request.params.id, request.body)
    )
    app.post('/admin/users/:id/lock', { schema: { params }, ...pre }, async (request) =>
      adminUsers.lock(request.user!, request.params.id)
    )
    app.post('/admin/users/:id/unlock', { schema: { params }, ...pre }, async (request) =>
      adminUsers.unlock(request.user!, request.params.id)
    )
    app.post('/admin/users/:id/reset-password', { schema: { params }, ...pre }, async (request) =>
      adminUsers.resetPassword(request.user!, request.params.id)
    )
    app.post('/admin/users/:id/unlink-google', { schema: { params }, ...pre }, async (request) =>
      adminUsers.unlinkGoogle(request.user!, request.params.id)
    )
    app.post('/admin/users/:id/restore', { schema: { params }, ...pre }, async (request) =>
      adminUsers.restore(request.user!, request.params.id)
    )
    app.delete('/admin/users/:id', { schema: { params }, ...pre }, async (request, reply) => {
      await adminUsers.remove(request.user!, request.params.id)
      return reply.status(204).send()
    })
  }
}
