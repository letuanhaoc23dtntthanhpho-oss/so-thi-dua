import type { RegisterInput, ResetPasswordInput } from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { verifyPassword, hashPassword } from '../../lib/password'
import type { PrismaClient } from '../../lib/prisma'
import { accountLockedError, classDeletedError, type AuthUser } from '../../plugins/auth'
import { nationalIdTaken, profileData } from '../student-profiles/profile-data'
import { loadAuthUser } from './auth-user'
import type { OtpService } from './otp.service'
import type { SessionService } from './session.service'

const OTP_ERRORS = {
  invalid: [400, 'otp_invalid', 'Mã xác nhận không đúng'],
  expired: [
    400,
    'otp_expired',
    'Mã xác nhận đã hết hạn hoặc không còn hiệu lực, vui lòng gửi mã mới'
  ],
  too_many_attempts: [400, 'otp_too_many_attempts', 'Nhập sai quá nhiều lần, vui lòng gửi mã mới'],
  no_code: [
    400,
    'otp_expired',
    'Mã xác nhận đã hết hạn hoặc không còn hiệu lực, vui lòng gửi mã mới'
  ]
} as const

export type AuthService = ReturnType<typeof createAuthService>

export function createAuthService(deps: {
  prisma: PrismaClient
  clock: Clock
  sessions: SessionService
  otp: OtpService
}) {
  const { prisma, clock, sessions, otp } = deps
  const userSelect = { id: true, email: true, fullName: true } as const

  return {
    /** Tạo tài khoản + gửi OTP + mở phiên. `input` đã được schema chuẩn hóa (email lowercase/trim). */
    async register(input: RegisterInput): Promise<{ userId: string; token: string }> {
      if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
        throw new HttpError(409, 'email_taken', 'Email này đã được đăng ký')
      }
      if (input.role === 'STUDENT') {
        const cls = input.classId
          ? await prisma.class.findFirst({
              where: { id: input.classId, deletedAt: null },
              select: { id: true }
            })
          : null
        if (!cls) throw new HttpError(400, 'class_not_found', 'Lớp không tồn tại')
        if (!input.profile) {
          throw new HttpError(400, 'profile_required', 'Vui lòng nhập hồ sơ học sinh')
        }
        if (
          await prisma.studentProfile.findUnique({
            where: { nationalId: input.profile.nationalId },
            select: { userId: true }
          })
        ) {
          throw nationalIdTaken()
        }
      }
      let user
      try {
        user = await prisma.user.create({
          data: {
            email: input.email,
            fullName: input.fullName,
            role: input.role,
            classId: input.role === 'STUDENT' ? (input.classId ?? null) : null,
            status: 'UNVERIFIED',
            passwordHash: await hashPassword(input.password),
            createdAt: clock.now(),
            privacyAcceptedAt: clock.now(),
            ...(input.role === 'STUDENT' && input.profile
              ? { studentProfile: { create: profileData(input.profile) } }
              : {})
          },
          select: userSelect
        })
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          if (JSON.stringify(e.meta ?? {}).includes('nationalId')) throw nationalIdTaken()
          throw new HttpError(409, 'email_taken', 'Email này đã được đăng ký')
        }
        throw e
      }
      await otp.issue(user)
      return { userId: user.id, token: await sessions.create(user.id) }
    },

    async verifyEmail(user: AuthUser, code: string): Promise<void> {
      const result = await otp.verify(user.id, code)
      if (result !== 'ok') {
        const [status, errCode, message] = OTP_ERRORS[result]
        throw new HttpError(status, errCode, message)
      }
      await prisma.user.update({
        where: { id: user.id },
        data: {
          emailVerifiedAt: clock.now(),
          ...(user.status === 'UNVERIFIED' ? { status: 'PENDING' } : {})
        }
      })
    },

    async resendOtp(user: AuthUser): Promise<void> {
      await otp.issue(user)
    },

    /** Luôn trả bình thường (không lộ email nào đã đăng ký); chỉ gửi mã khi tài khoản đủ điều kiện. */
    async forgotPassword(email: string): Promise<void> {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, fullName: true, emailVerifiedAt: true, lockedAt: true }
      })
      if (!user || !user.emailVerifiedAt || user.lockedAt) return
      try {
        await otp.issue(user, 'RESET_PASSWORD')
      } catch (e) {
        if (e instanceof HttpError && e.code === 'otp_cooldown') return
        throw e
      }
    },

    async resetPassword(i: ResetPasswordInput): Promise<void> {
      const user = await prisma.user.findUnique({
        where: { email: i.email },
        select: { id: true, emailVerifiedAt: true, lockedAt: true }
      })
      if (!user || !user.emailVerifiedAt || user.lockedAt) {
        const [status, code, message] = OTP_ERRORS.invalid
        throw new HttpError(status, code, message)
      }
      const result = await otp.verify(user.id, i.code, 'RESET_PASSWORD')
      if (result !== 'ok') {
        const [status, code, message] = OTP_ERRORS[result]
        throw new HttpError(status, code, message)
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(i.newPassword) }
      })
      await sessions.revokeAll(user.id)
    },

    async login(email: string, password: string): Promise<{ userId: string; token: string }> {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true }
      })
      const ok = user ? await verifyPassword(user.passwordHash, password) : false
      if (!user || !ok)
        throw new HttpError(401, 'invalid_credentials', 'Email hoặc mật khẩu không đúng')
      // Chỉ báo sau khi mật khẩu đúng để không lộ trạng thái tài khoản/lớp.
      const ctx = await loadAuthUser(prisma, user.id)
      if (ctx?.lockedAt) throw accountLockedError()
      if (ctx && ctx.role === 'STUDENT' && ctx.classDeleted) throw classDeletedError(ctx.className)
      return { userId: user.id, token: await sessions.create(user.id) }
    },

    async logout(token: string): Promise<void> {
      await sessions.revoke(token)
    },

    async loadAuthUser(userId: string): Promise<AuthUser> {
      const u = await loadAuthUser(prisma, userId)
      if (!u) throw new HttpError(401, 'unauthenticated', 'Vui lòng đăng nhập')
      return u
    }
  }
}
