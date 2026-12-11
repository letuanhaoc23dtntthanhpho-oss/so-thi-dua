import {
  APP_NAME,
  AUTH_REDIRECT_ERRORS,
  type RegisterInput,
  type ResetPasswordInput
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { createWindowLimiter } from '../../lib/window-limiter'
import { verifyPassword, hashPassword } from '../../lib/password'
import type { Mailer } from '../../lib/mailer'
import type { PrismaClient } from '../../lib/prisma'
import { accountLockedError, classDeletedError, type AuthUser } from '../../plugins/auth'
import { nationalIdTaken, profileData } from '../student-profiles/profile-data'
import { loadAuthUser } from './auth-user'
import { signupTicketMissing, type SignupService } from './signup.service'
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

let dummyHashPromise: Promise<string> | undefined
const dummyHash = (): Promise<string> =>
  (dummyHashPromise ??= hashPassword('dummy-password-for-timing'))

export type AuthService = ReturnType<typeof createAuthService>

/** Tối đa 5 thư nhắc đăng nhập Google mỗi tài khoản mỗi 24 giờ. */
const GOOGLE_REMINDER_LIMIT = { max: 5, windowMs: 24 * 3_600_000 } as const

export function createAuthService(deps: {
  prisma: PrismaClient
  clock: Clock
  sessions: SessionService
  otp: OtpService
  signup: SignupService
  mailer: Mailer
}) {
  const { prisma, clock, sessions, otp, signup, mailer } = deps
  const reminders = createWindowLimiter(clock)

  return {
    /**
     * Tạo tài khoản PENDING từ vé đã xác minh email (mã hoặc Google). Email lấy từ vé, không nhận từ body.
     * Một transaction: đốt vé (một lần) → kiểm email/CCCD → tạo user; lỗi thì vé còn nguyên.
     */
    async register(
      input: RegisterInput,
      ticket: string | undefined
    ): Promise<{ userId: string; token: string }> {
      if (!ticket) throw signupTicketMissing()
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
      }
      let user
      try {
        user = await prisma.$transaction(async (tx) => {
          const t = await signup.consume(tx, ticket)
          if (t.via === 'EMAIL' && !input.password) {
            throw new HttpError(400, 'validation_failed', 'Dữ liệu không hợp lệ', [
              { instancePath: '/password', keyword: 'required', message: 'Vui lòng nhập mật khẩu' }
            ])
          }
          const passwordHash =
            t.via === 'EMAIL' && input.password ? await hashPassword(input.password) : null
          if (input.role === 'STUDENT' && input.profile) {
            if (
              await tx.studentProfile.findUnique({
                where: { nationalId: input.profile.nationalId },
                select: { userId: true }
              })
            ) {
              throw nationalIdTaken()
            }
          }
          if (await tx.user.findUnique({ where: { email: t.email }, select: { id: true } })) {
            throw new HttpError(409, 'email_taken', 'Email này đã được đăng ký')
          }
          const now = clock.now()
          return tx.user.create({
            data: {
              email: t.email,
              fullName: input.fullName,
              role: input.role,
              classId: input.role === 'STUDENT' ? (input.classId ?? null) : null,
              status: 'PENDING',
              passwordHash,
              googleSub: t.via === 'GOOGLE' ? t.googleSub : null,
              emailVerifiedAt: now,
              createdAt: now,
              privacyAcceptedAt: now,
              ...(input.role === 'STUDENT' && input.profile
                ? { studentProfile: { create: profileData(input.profile) } }
                : {})
            },
            select: { id: true }
          })
        })
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          if (JSON.stringify(e.meta ?? {}).includes('nationalId')) throw nationalIdTaken()
          if (JSON.stringify(e.meta ?? {}).includes('googleSub')) {
            throw new HttpError(
              409,
              'google_linked_other',
              AUTH_REDIRECT_ERRORS.google_linked_other
            )
          }
          throw new HttpError(409, 'email_taken', 'Email này đã được đăng ký')
        }
        throw e
      }
      return { userId: user.id, token: await sessions.create(user.id) }
    },

    /** Luôn trả bình thường (không lộ email nào đã đăng ký); chỉ gửi mã khi tài khoản đủ điều kiện. */
    async forgotPassword(email: string, onError: (err: unknown) => void = () => {}): Promise<void> {
      const user = await prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          fullName: true,
          emailVerifiedAt: true,
          lockedAt: true,
          googleSub: true,
          passwordHash: true
        }
      })
      if (!user || !user.emailVerifiedAt || user.lockedAt) return
      // Tài khoản Google không dùng mật khẩu: không tạo mã, chỉ nhắc cách đăng nhập (gửi nền, cùng giới hạn của route).
      if (user.googleSub !== null && user.passwordHash === null) {
        // Trần theo tài khoản: không để nhiều IP dùng thư nhắc làm spam hộp thư một người.
        try {
          reminders.hit(`google-reminder|${user.id}`, GOOGLE_REMINDER_LIMIT)
        } catch {
          return
        }
        void mailer
          .send({
            to: user.email,
            subject: `Đăng nhập ${APP_NAME} bằng Google`,
            text: `Xin chào ${user.fullName},\n\nTài khoản của bạn đăng nhập bằng Google nên không có mật khẩu. Hãy mở trang đăng nhập và bấm "Tiếp tục với Google".\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này.`
          })
          .catch(onError)
        return
      }
      // Gửi nền: thời gian/lỗi SMTP không được lộ qua phản hồi (email có tồn tại hay không).
      void otp.issue(user, 'RESET_PASSWORD').catch((e: unknown) => {
        if (e instanceof HttpError && e.code === 'otp_cooldown') return
        if (e instanceof HttpError && e.code === 'otp_daily_cap') {
          onError(new Error(`Vượt trần mã đặt lại mật khẩu trong 24 giờ: ${user.id}`))
          return
        }
        onError(e)
      })
    },

    async resetPassword(i: ResetPasswordInput): Promise<void> {
      const user = await prisma.user.findUnique({
        where: { email: i.email },
        select: {
          id: true,
          emailVerifiedAt: true,
          lockedAt: true,
          googleSub: true,
          passwordHash: true
        }
      })
      const googleOnly = user?.googleSub != null && user.passwordHash === null
      if (!user || !user.emailVerifiedAt || user.lockedAt || googleOnly) {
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

    async login(
      email: string,
      password: string,
      remember = true
    ): Promise<{ userId: string; token: string }> {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true }
      })
      // Email lạ vẫn so khớp với hash giả để thời gian phản hồi không lộ email có tồn tại.
      const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash()), password)
      // Tài khoản không có mật khẩu (tạo bằng Google): so với hash giả rồi từ chối như sai mật khẩu.
      if (!user || !user.passwordHash || !ok)
        throw new HttpError(401, 'invalid_credentials', 'Email hoặc mật khẩu không đúng')
      // Chỉ báo sau khi mật khẩu đúng để không lộ trạng thái tài khoản/lớp.
      const ctx = await loadAuthUser(prisma, user.id)
      if (ctx?.lockedAt) throw accountLockedError()
      if (ctx && ctx.role === 'STUDENT' && ctx.classDeleted) throw classDeletedError(ctx.className)
      return { userId: user.id, token: await sessions.create(user.id, { persistent: remember }) }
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
