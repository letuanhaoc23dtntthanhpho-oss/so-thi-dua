import { createHash, randomBytes } from 'node:crypto'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'

export const SESSION_TTL_MS = 30 * 24 * 3600_000

export interface SessionService {
  create(userId: string): Promise<string>
  resolveUserId(token: string): Promise<string | null>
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
    async create(userId) {
      const token = randomBytes(32).toString('base64url')
      const now = clock.now()
      await prisma.authSession.create({
        data: {
          userId,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
          createdAt: now,
          lastUsedAt: now
        }
      })
      return token
    },

    async resolveUserId(token) {
      const tokenHash = hashToken(token)
      const session = await prisma.authSession.findUnique({ where: { tokenHash } })
      if (!session) return null
      const now = clock.now()
      if (session.expiresAt.getTime() <= now.getTime()) {
        await prisma.authSession.deleteMany({ where: { id: session.id } })
        return null
      }
      await prisma.authSession.updateMany({ where: { id: session.id }, data: { lastUsedAt: now } })
      return session.userId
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
