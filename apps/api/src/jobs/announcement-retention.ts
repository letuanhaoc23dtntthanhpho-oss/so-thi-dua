import type { Prisma } from '../generated/prisma/client.js'
import { announcementRetentionCutoff } from '@sotd/shared'
import type { PrismaClient } from '../lib/prisma'
import type { RetentionStep } from './retention'

/** Xóa Thông báo quá 3 tháng, kể cả bài ghim (D-68); lượt đọc xóa theo bằng Cascade. */
export async function purgeOldAnnouncements(
  db: PrismaClient | Prisma.TransactionClient,
  now: Date
): Promise<number> {
  const r = await db.announcement.deleteMany({
    where: { createdAt: { lt: announcementRetentionCutoff(now) } }
  })
  return r.count
}

export const announcementsStep: RetentionStep = {
  name: 'announcements',
  run: (deps, now) => purgeOldAnnouncements(deps.prisma, now)
}
