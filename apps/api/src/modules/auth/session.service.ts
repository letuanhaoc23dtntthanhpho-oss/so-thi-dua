import { createHash, randomBytes } from 'node:crypto'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'

const DAY_MS = 24 * 3600_000
/** Phiên ghi nhớ đăng nhập: 90 ngày trượt. */
export const SESSION_TTL_MS = 90 * DAY_MS
/** Phiên không ghi nhớ: 24 giờ trượt. */
export const SHORT_SESSION_TTL_MS = DAY_MS
/** Phiên ghi nhớ: gia hạn tối đa 1 lần/ngày. Phiên 24 giờ: tối đa 1 lần/giờ (1 ngày vô nghĩa với TTL 24 giờ). */
export const SESSION_RENEW_AFTER_MS = DAY_MS
export const SHORT_SESSION_RENEW_AFTER_MS = 3600_000

export interface ResolvedSession {
  userId: string
  persistent: boolean
  /** true nếu vừa kéo dài hạn → cần gửi lại cookie. */
  renewed: boolean
}

export interface SessionService {
  create(userId: string, opts?: { persistent?: boolean }): Promise<string>
  resolve(token: string): Promise<ResolvedSession | null>
  revoke(token: string): Promise<void>
  revokeAll(userId: string): Promise<void>
  /** Hủy mọi phiên của người dùng trừ phiên có token keepToken. */
  revokeOthers(userId: string, keepToken: string): Promise<void>
  /** Đặt dấu xác nhận Google (xóa tài khoản) cho phiên. */
  markReauth(token: string): Promise<void>
  /** true nếu phiên có dấu còn trong 5 phút; xóa dấu nguyên tử (một lần). */
  consumeReauth(token: string, now: Date): Promise<boolean>
}

export const REAUTH_TTL_MS = 5 * 60_000

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

export function createSessionService(deps: { prisma: PrismaClient; clock: Clock }): SessionService {
  const { prisma, clock } = deps
  return {
    async create(userId, opts) {
      const persistent = opts?.persistent ?? true
      const token = randomBytes(32).toString('base64url')
      const now = clock.now()
      await prisma.authSession.create({
        data: {
          userId,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + (persistent ? SESSION_TTL_MS : SHORT_SESSION_TTL_MS)),
          persistent,
          createdAt: now,
          lastUsedAt: now
        }
      })
      return token
    },

    async resolve(token) {
      const tokenHash = hashToken(token)
      const session = await prisma.authSession.findUnique({ where: { tokenHash } })
      if (!session) return null
      const now = clock.now()
      if (session.expiresAt.getTime() <= now.getTime()) {
        await prisma.authSession.deleteMany({ where: { id: session.id } })
        return null
      }
      const ttl = session.persistent ? SESSION_TTL_MS : SHORT_SESSION_TTL_MS
      const throttle = session.persistent ? SESSION_RENEW_AFTER_MS : SHORT_SESSION_RENEW_AFTER_MS
      const renewed = session.expiresAt.getTime() - now.getTime() < ttl - throttle
      await prisma.authSession.updateMany({
        where: { id: session.id },
        data: renewed
          ? { lastUsedAt: now, expiresAt: new Date(now.getTime() + ttl) }
          : { lastUsedAt: now }
      })
      return { userId: session.userId, persistent: session.persistent, renewed }
    },

    async revoke(token) {
      await prisma.authSession.deleteMany({ where: { tokenHash: hashToken(token) } })
    },

    async revokeAll(userId) {
      await prisma.authSession.deleteMany({ where: { userId } })
    },

    async markReauth(token) {
      await prisma.authSession.updateMany({
        where: { tokenHash: hashToken(token) },
        data: { reauthAt: clock.now() }
      })
    },

    async consumeReauth(token, now) {
      const res = await prisma.authSession.updateMany({
        where: {
          tokenHash: hashToken(token),
          reauthAt: { gt: new Date(now.getTime() - REAUTH_TTL_MS) }
        },
        data: { reauthAt: null }
      })
      return res.count === 1
    },

    async revokeOthers(userId, keepToken) {
      await prisma.authSession.deleteMany({
        where: { userId, tokenHash: { not: hashToken(keepToken) } }
      })
    }
  }
}
