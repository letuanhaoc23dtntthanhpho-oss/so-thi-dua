import type { Prisma } from '../../generated/prisma/client.js'
import { canResubmit, type ChangePasswordInput } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { hashPassword, verifyPassword } from '../../lib/password'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import type { SessionService } from '../auth/session.service'
import { assertNotLastAdmin, lockAdmins } from './last-admin'
import { releaseRoles } from './release-roles'

/** Xóa mềm tài khoản + giải phóng chức vụ (dùng chung cho tự xóa và Admin xóa). Gọi trong transaction; sau đó gọi sessions.revokeAll. */
export async function softDeleteAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date
): Promise<void> {
  await tx.user.update({ where: { id: userId }, data: { deletedAt: now } })
  await releaseRoles(tx, userId)
}

export type AccountService = ReturnType<typeof createAccountService>

export function createAccountService(deps: {
  prisma: PrismaClient
  clock: Clock
  sessions: SessionService
}) {
  const { prisma, clock, sessions } = deps
  return {
    async updateName(userId: string, fullName: string): Promise<void> {
      await prisma.user.update({ where: { id: userId }, data: { fullName } })
    },

    async resubmit(user: AuthUser): Promise<void> {
      if (user.deletedAt) throw new HttpError(403, 'account_deleted', 'Tài khoản đã bị xóa')
      if (user.status !== 'REJECTED')
        throw new HttpError(409, 'not_rejected', 'Tài khoản không ở trạng thái bị từ chối')
      const r = canResubmit(user, clock.now())
      if (!r.allowed) {
        throw new HttpError(429, 'resubmit_locked', 'Bạn cần chờ thêm trước khi gửi duyệt lại', {
          retryAt: r.retryAt!.toISOString()
        })
      }
      await prisma.user.update({ where: { id: user.id }, data: { status: 'PENDING' } })
    },

    async changePassword(
      user: AuthUser,
      currentToken: string,
      i: ChangePasswordInput
    ): Promise<void> {
      const row = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { passwordHash: true }
      })
      if (row.passwordHash === null) {
        throw new HttpError(
          400,
          'password_not_set',
          'Tài khoản đăng nhập bằng Google không dùng mật khẩu.'
        )
      }
      if (!(await verifyPassword(row.passwordHash, i.currentPassword))) {
        throw new HttpError(400, 'invalid_password', 'Mật khẩu không đúng')
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(i.newPassword) }
      })
      await sessions.revokeOthers(user.id, currentToken)
    },

    async deleteAccount(
      user: AuthUser,
      currentToken: string,
      password: string | undefined
    ): Promise<void> {
      const row = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { passwordHash: true }
      })
      if (row.passwordHash === null) {
        // Tài khoản Google không mật khẩu: cần dấu xác nhận lại bằng Google (5 phút, dùng một lần).
        if (!(await sessions.consumeReauth(currentToken, clock.now()))) {
          throw new HttpError(
            400,
            'reauth_required',
            'Vui lòng xác nhận lại bằng Google trước khi xóa tài khoản.'
          )
        }
      } else {
        if (password === undefined) {
          throw new HttpError(400, 'password_required', 'Vui lòng nhập mật khẩu')
        }
        if (!(await verifyPassword(row.passwordHash, password))) {
          throw new HttpError(400, 'invalid_password', 'Mật khẩu không đúng')
        }
      }
      await prisma.$transaction(async (tx) => {
        await lockAdmins(tx)
        const me = await tx.user.findUniqueOrThrow({
          where: { id: user.id },
          select: { id: true, role: true, lockedAt: true, deletedAt: true }
        })
        await assertNotLastAdmin(tx, me)
        await softDeleteAccount(tx, user.id, clock.now())
      })
      await sessions.revokeAll(user.id)
    }
  }
}
