import type { AiUsageKind } from '../generated/prisma/client.js'
import { HttpError } from './http-error'
import type { PrismaClient } from './prisma'

/**
 * Ghi một lượt dùng AI nếu người dùng chưa vượt giới hạn trong cửa sổ trượt.
 * Khóa advisory theo (user, kind) để hai request đồng thời không cùng lọt qua.
 */
export async function reserveAiUsage(
  prisma: PrismaClient,
  i: { userId: string; kind: AiUsageKind; now: Date; limit: number; windowMs: number }
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai:${i.userId}:${i.kind}`}))`
    const since = new Date(i.now.getTime() - i.windowMs)
    const recent = await tx.aiUsage.findMany({
      where: { userId: i.userId, kind: i.kind, createdAt: { gt: since } },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true }
    })
    if (recent.length >= i.limit) {
      const retryAt = new Date(recent[0]!.createdAt.getTime() + i.windowMs).toISOString()
      throw new HttpError(
        429,
        'rate_limited',
        'Bạn đã dùng AI 20 lần trong 10 phút. Hãy thử lại sau.',
        { retryAt }
      )
    }
    await tx.aiUsage.create({ data: { userId: i.userId, kind: i.kind, createdAt: i.now } })
  })
}
