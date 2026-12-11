import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { APP_NAME, type SignupTicket } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Env } from '../../config/env'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import type { Mailer } from '../../lib/mailer'
import type { PrismaClient } from '../../lib/prisma'
import { OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS } from './otp.service'

/** Vé đăng ký hiệu lực 30 phút kể từ lúc xác minh. */
export const SIGNUP_TICKET_TTL_MS = 30 * 60_000
/** Tối đa 5 mã/email/24 giờ. */
export const SIGNUP_CODES_PER_DAY = 5
const DAY_MS = 24 * 3_600_000

export const SIGNUP_COOKIE = 'sotd_signup'
export const SIGNUP_COOKIE_PATH = '/api/v1/auth'

/** Tuỳ chọn cookie vé (dùng chung cho luồng mã email và callback Google). */
export function signupCookieOptions(env: Pick<Env, 'SESSION_COOKIE_SECURE'>) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.SESSION_COOKIE_SECURE,
    path: SIGNUP_COOKIE_PATH,
    maxAge: SIGNUP_TICKET_TTL_MS / 1000
  }
}

export function signupTicketMissing(): HttpError {
  return new HttpError(
    400,
    'signup_ticket_missing',
    'Vui lòng xác minh email trước khi đăng ký'
  )
}

const CODE_ERRORS = {
  invalid: new HttpError(400, 'otp_invalid', 'Mã xác minh không đúng'),
  expired: new HttpError(
    400,
    'otp_expired',
    'Mã xác minh đã hết hạn hoặc không còn hiệu lực, vui lòng gửi mã mới'
  ),
  tooMany: new HttpError(
    400,
    'otp_too_many_attempts',
    'Nhập sai quá nhiều lần, vui lòng gửi mã mới'
  )
}
const codeError = (e: HttpError): HttpError => new HttpError(e.status, e.code, e.message)

type Via = 'EMAIL' | 'GOOGLE'
export type ConsumedTicket = { email: string; via: Via; googleSub: string | null }

export interface SignupService {
  sendCode(email: string, ip: string): Promise<void>
  verifyCode(email: string, code: string): Promise<{ ticket: string; info: SignupTicket }>
  createGoogleTicket(p: {
    email: string
    sub: string
    name: string | null
  }): Promise<{ ticket: string; info: SignupTicket }>
  peek(ticket: string): Promise<SignupTicket | null>
  discard(ticket: string): Promise<void>
  consume(tx: Prisma.TransactionClient, ticket: string): Promise<ConsumedTicket>
}

const hashTicket = (ticket: string): string => createHash('sha256').update(ticket).digest('hex')

export function createSignupService(deps: {
  prisma: PrismaClient
  mailer: Mailer
  clock: Clock
  secret: string
}): SignupService {
  const { prisma, mailer, clock, secret } = deps
  const hmac = (code: string): Buffer => createHmac('sha256', secret).update(code).digest()
  const newTicket = () => {
    const ticket = randomBytes(32).toString('base64url')
    return { ticket, hash: hashTicket(ticket) }
  }

  return {
    async sendCode(email, ip) {
      const now = clock.now()
      if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
        throw new HttpError(409, 'email_taken', 'Email này đã được đăng ký')
      }
      const last = await prisma.signupVerification.findFirst({
        where: { email, via: 'EMAIL' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true }
      })
      if (last) {
        const elapsed = now.getTime() - last.createdAt.getTime()
        if (elapsed < OTP_RESEND_MS) {
          throw new HttpError(429, 'otp_cooldown', 'Vui lòng chờ trước khi gửi lại mã', {
            retryAfterSec: Math.ceil((OTP_RESEND_MS - elapsed) / 1000)
          })
        }
      }
      const issued = await prisma.signupVerification.count({
        where: { email, via: 'EMAIL', createdAt: { gt: new Date(now.getTime() - DAY_MS) } }
      })
      if (issued >= SIGNUP_CODES_PER_DAY) {
        throw new HttpError(429, 'otp_daily_cap', 'Đã gửi quá nhiều mã trong 24 giờ')
      }
      const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
      const created = await prisma.signupVerification.create({
        data: {
          email,
          via: 'EMAIL',
          codeHash: hmac(code).toString('hex'),
          expiresAt: new Date(now.getTime() + OTP_TTL_MS),
          ip,
          createdAt: now
        },
        select: { id: true }
      })
      try {
        await mailer.send({
          to: email,
          subject: `Mã xác minh ${APP_NAME}`,
          text: `Xin chào,\n\nMã xác minh email của bạn là: ${code}\n\nMã có hiệu lực trong 10 phút.\nNếu bạn không yêu cầu mã này, hãy bỏ qua thư này.`
        })
      } catch (err) {
        // Thư không tới ⇒ bỏ dòng này (không tính chờ gửi lại / trần ngày); mã cũ vẫn dùng được.
        await prisma.signupVerification.delete({ where: { id: created.id } })
        throw Object.assign(
          new HttpError(
            503,
            'mail_send_failed',
            'Chưa gửi được mã, vui lòng thử lại sau ít phút'
          ),
          { cause: err }
        )
      }
      // Thư đã đi ⇒ mã mới thay mọi mã cũ chưa dùng.
      await prisma.signupVerification.updateMany({
        where: {
          email,
          via: 'EMAIL',
          verifiedAt: null,
          id: { not: created.id },
          expiresAt: { gt: now }
        },
        data: { expiresAt: now }
      })
    },

    async verifyCode(email, code) {
      const now = clock.now()
      const row = await prisma.signupVerification.findFirst({
        where: { email, via: 'EMAIL', verifiedAt: null, codeHash: { not: null } },
        orderBy: { createdAt: 'desc' }
      })
      if (!row || row.codeHash === null) throw codeError(CODE_ERRORS.expired)
      if (row.expiresAt.getTime() <= now.getTime()) throw codeError(CODE_ERRORS.expired)
      // Giành một lượt thử nguyên tử TRƯỚC khi so sánh để request song song không vượt trần.
      const claim = await prisma.signupVerification.updateMany({
        where: { id: row.id, verifiedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } }
      })
      if (claim.count === 0) throw codeError(CODE_ERRORS.tooMany)
      const expected = Buffer.from(row.codeHash, 'hex')
      const actual = hmac(code)
      if (
        expected.length !== actual.length ||
        !timingSafeEqual(expected as unknown as Uint8Array, actual as unknown as Uint8Array)
      ) {
        const after = await prisma.signupVerification.findUnique({
          where: { id: row.id },
          select: { attempts: true }
        })
        throw codeError(
          (after?.attempts ?? OTP_MAX_ATTEMPTS) >= OTP_MAX_ATTEMPTS
            ? CODE_ERRORS.tooMany
            : CODE_ERRORS.invalid
        )
      }
      const { ticket, hash } = newTicket()
      // Chỉ một request thắng khi nhập đồng thời.
      const won = await prisma.signupVerification.updateMany({
        where: { id: row.id, verifiedAt: null },
        data: {
          verifiedAt: now,
          ticketHash: hash,
          ticketExpiresAt: new Date(now.getTime() + SIGNUP_TICKET_TTL_MS)
        }
      })
      if (won.count !== 1) throw codeError(CODE_ERRORS.expired)
      return { ticket, info: { email, via: 'EMAIL', fullName: null } }
    },

    async createGoogleTicket(p) {
      const now = clock.now()
      const { ticket, hash } = newTicket()
      await prisma.signupVerification.create({
        data: {
          email: p.email,
          via: 'GOOGLE',
          googleSub: p.sub,
          googleName: p.name,
          expiresAt: now,
          verifiedAt: now,
          ticketHash: hash,
          ticketExpiresAt: new Date(now.getTime() + SIGNUP_TICKET_TTL_MS),
          createdAt: now
        }
      })
      return { ticket, info: { email: p.email, via: 'GOOGLE', fullName: p.name } }
    },

    async peek(ticket) {
      const row = await prisma.signupVerification.findFirst({
        where: {
          ticketHash: hashTicket(ticket),
          consumedAt: null,
          ticketExpiresAt: { gt: clock.now() }
        },
        select: { email: true, via: true, googleName: true }
      })
      return row ? { email: row.email, via: row.via, fullName: row.googleName } : null
    },

    async discard(ticket) {
      // Giữ hàng (không xóa) để thời gian chờ gửi lại / trần ngày vẫn tính theo createdAt.
      await prisma.signupVerification.updateMany({
        where: { ticketHash: hashTicket(ticket), consumedAt: null },
        data: { consumedAt: clock.now() }
      })
    },

    async consume(tx, ticket) {
      const hash = hashTicket(ticket)
      const now = clock.now()
      // Cập nhật có điều kiện: hai request song song cùng vé thì chỉ một request thắng.
      const res = await tx.signupVerification.updateMany({
        where: { ticketHash: hash, consumedAt: null, ticketExpiresAt: { gt: now } },
        data: { consumedAt: now }
      })
      if (res.count !== 1) throw signupTicketMissing()
      const row = await tx.signupVerification.findUniqueOrThrow({
        where: { ticketHash: hash },
        select: { email: true, via: true, googleSub: true }
      })
      return { email: row.email, via: row.via, googleSub: row.googleSub }
    }
  }
}
