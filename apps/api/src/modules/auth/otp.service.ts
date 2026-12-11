import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { APP_NAME } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import type { OtpPurpose } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { Mailer } from '../../lib/mailer'
import type { PrismaClient } from '../../lib/prisma'

export const OTP_TTL_MS = 600_000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RESEND_MS = 60_000
/** Đặt lại mật khẩu: trần theo tài khoản trong 24 giờ (chống đoán mã bằng nhiều IP). */
export const RESET_CODES_PER_DAY = 5
export const RESET_ATTEMPTS_PER_DAY = 10
const DAY_MS = 24 * 3_600_000

export type OtpVerifyResult = 'ok' | 'invalid' | 'expired' | 'too_many_attempts' | 'no_code'

export interface OtpService {
  issue(user: { id: string; email: string; fullName: string }, purpose?: OtpPurpose): Promise<void>
  verify(userId: string, code: string, purpose?: OtpPurpose): Promise<OtpVerifyResult>
}

export function createOtpService(deps: {
  prisma: PrismaClient
  mailer: Mailer
  clock: Clock
  secret: string
}): OtpService {
  const { prisma, mailer, clock, secret } = deps
  const hmac = (code: string): Buffer => createHmac('sha256', secret).update(code).digest()

  return {
    async issue(user, purpose = 'VERIFY_EMAIL') {
      const now = clock.now()
      const last = await prisma.emailOtp.findFirst({
        where: { userId: user.id, purpose },
        orderBy: { createdAt: 'desc' }
      })
      if (last) {
        const elapsed = now.getTime() - last.createdAt.getTime()
        if (elapsed < OTP_RESEND_MS) {
          const retryAfterSec = Math.ceil((OTP_RESEND_MS - elapsed) / 1000)
          throw new HttpError(429, 'otp_cooldown', 'Vui lòng chờ trước khi gửi lại mã', {
            retryAfterSec
          })
        }
      }
      if (purpose === 'RESET_PASSWORD') {
        const issued = await prisma.emailOtp.count({
          where: { userId: user.id, purpose, createdAt: { gt: new Date(now.getTime() - DAY_MS) } }
        })
        if (issued >= RESET_CODES_PER_DAY) {
          throw new HttpError(429, 'otp_daily_cap', 'Đã gửi quá nhiều mã trong 24 giờ')
        }
      }
      const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
      const created = await prisma.emailOtp.create({
        data: {
          userId: user.id,
          purpose,
          codeHash: hmac(code).toString('hex'),
          expiresAt: new Date(now.getTime() + OTP_TTL_MS),
          createdAt: now
        },
        select: { id: true }
      })
      try {
        await mailer.send(
          purpose === 'RESET_PASSWORD'
            ? {
                to: user.email,
                subject: `Mã đặt lại mật khẩu ${APP_NAME}`,
                text: `Xin chào ${user.fullName},\n\nMã đặt lại mật khẩu của bạn là: ${code}\n\nMã có hiệu lực trong 10 phút.\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua thư này.`
              }
            : {
                to: user.email,
                subject: `Mã xác nhận ${APP_NAME}`,
                text: `Xin chào ${user.fullName},\n\nMã xác nhận email của bạn là: ${code}\n\nMã có hiệu lực trong 10 phút.\nNếu bạn không đăng ký tài khoản, hãy bỏ qua thư này.`
              }
        )
      } catch (err) {
        // Thư không tới ⇒ bỏ mã này (không tính thời gian chờ gửi lại / trần ngày); mã cũ vẫn dùng được.
        await prisma.emailOtp.delete({ where: { id: created.id } })
        throw Object.assign(new HttpError(503, 'mail_send_failed', 'Chưa gửi được thư, vui lòng bấm "Gửi lại mã" sau ít phút'), { cause: err })
      }
      // Thư đã đi ⇒ mã mới thay mọi mã cũ còn hiệu lực.
      await prisma.emailOtp.updateMany({
        where: { userId: user.id, purpose, consumedAt: null, id: { not: created.id } },
        data: { consumedAt: now }
      })
    },

    async verify(userId, code, purpose = 'VERIFY_EMAIL') {
      const now = clock.now()
      const otp = await prisma.emailOtp.findFirst({
        where: { userId, purpose, consumedAt: null },
        orderBy: { createdAt: 'desc' }
      })
      if (!otp) return 'no_code'
      if (otp.expiresAt.getTime() <= now.getTime()) return 'expired'
      if (purpose === 'RESET_PASSWORD') {
        const agg = await prisma.emailOtp.aggregate({
          where: { userId, purpose, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
          _sum: { attempts: true }
        })
        if ((agg._sum.attempts ?? 0) >= RESET_ATTEMPTS_PER_DAY) return 'too_many_attempts'
      }
      // Giành một lượt thử nguyên tử TRƯỚC khi so sánh để request song song không vượt trần.
      const claim = await prisma.emailOtp.updateMany({
        where: { id: otp.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } }
      })
      if (claim.count === 0) return 'too_many_attempts'

      const expected = Buffer.from(otp.codeHash, 'hex')
      const actual = hmac(code)
      // Ép kiểu: `exceljs` khai báo `interface Buffer extends ArrayBuffer` toàn cục làm Buffer không còn khớp Uint8Array.
      if (
        expected.length === actual.length &&
        timingSafeEqual(expected as unknown as Uint8Array, actual as unknown as Uint8Array)
      ) {
        // Chỉ một request thắng khi nhập đồng thời.
        const res = await prisma.emailOtp.updateMany({
          where: { id: otp.id, consumedAt: null },
          data: { consumedAt: now }
        })
        return res.count === 1 ? 'ok' : 'no_code'
      }
      const after = await prisma.emailOtp.findUnique({
        where: { id: otp.id },
        select: { attempts: true }
      })
      return (after?.attempts ?? OTP_MAX_ATTEMPTS) >= OTP_MAX_ATTEMPTS
        ? 'too_many_attempts'
        : 'invalid'
    }
  }
}
