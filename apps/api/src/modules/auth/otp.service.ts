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
      const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
      await prisma.$transaction([
        prisma.emailOtp.updateMany({
          where: { userId: user.id, purpose, consumedAt: null },
          data: { consumedAt: now }
        }),
        prisma.emailOtp.create({
          data: {
            userId: user.id,
            purpose,
            codeHash: hmac(code).toString('hex'),
            expiresAt: new Date(now.getTime() + OTP_TTL_MS),
            createdAt: now
          }
        })
      ])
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
    },

    async verify(userId, code, purpose = 'VERIFY_EMAIL') {
      const now = clock.now()
      const otp = await prisma.emailOtp.findFirst({
        where: { userId, purpose, consumedAt: null },
        orderBy: { createdAt: 'desc' }
      })
      if (!otp) return 'no_code'
      if (otp.expiresAt.getTime() <= now.getTime()) return 'expired'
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
