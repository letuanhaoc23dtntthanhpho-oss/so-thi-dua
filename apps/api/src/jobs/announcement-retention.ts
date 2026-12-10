import type { Prisma } from '../generated/prisma/client.js'
import { announcementRetentionCutoff } from '@sotd/shared'
import type { PrismaClient } from '../lib/prisma'
import type { ObjectStorage } from '../lib/storage'
import type { RetentionStep } from './retention'

/** Xóa Thông báo quá 3 tháng, kể cả bài ghim; lượt đọc xóa theo bằng Cascade. */
export async function purgeOldAnnouncements(
  db: PrismaClient | Prisma.TransactionClient,
  now: Date,
  storage?: ObjectStorage
): Promise<number> {
  const where = { createdAt: { lt: announcementRetentionCutoff(now) } }
  const files = storage
    ? await db.announcementAttachment.findMany({
        where: { announcement: where },
        select: { storageKey: true }
      })
    : []
  const r = await db.announcement.deleteMany({ where })
  if (storage && files.length > 0) {
    await storage.deleteMany(files.map((f) => f.storageKey)).catch(() => undefined)
  }
  return r.count
}

/** Xóa file `announcements/…` không còn bản ghi đính kèm (vd. lớp bị xóa kéo theo thông báo). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function sweepOrphanAnnouncementFiles(
  db: PrismaClient | Prisma.TransactionClient,
  storage: ObjectStorage
): Promise<number> {
  const keys = await storage.list('announcements')
  if (keys.length === 0) return 0
  // Chỉ xóa file của thông báo KHÔNG còn tồn tại (key: announcements/<announcementId>/<file>).
  // Không so với bản ghi đính kèm, để không xóa nhầm file đang tải lên (đã put, chưa ghi bản ghi).
  const annIdOf = (k: string): string | null => {
    const id = k.split('/')[1]
    return id && UUID_RE.test(id) ? id : null
  }
  const ids = [...new Set(keys.map(annIdOf).filter((x): x is string => x !== null))]
  const alive = new Set(
    (await db.announcement.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(
      (r) => r.id
    )
  )
  const orphan = keys.filter((k) => {
    const id = annIdOf(k)
    return id === null || !alive.has(id)
  })
  if (orphan.length > 0) await storage.deleteMany(orphan)
  return orphan.length
}

export const announcementsStep: RetentionStep = {
  name: 'announcements',
  async run(deps, now) {
    const purged = await purgeOldAnnouncements(deps.prisma, now, deps.storage)
    await sweepOrphanAnnouncementFiles(deps.prisma, deps.storage)
    return purged
  }
}
