import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createAnnouncement, createClass, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage/in-memory'
import {
  announcementsStep,
  purgeOldAnnouncements,
  sweepOrphanAnnouncementFiles
} from '../../src/jobs/announcement-retention'
import { runRetention } from '../../src/jobs/retention'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage
let clock: TestClock

beforeAll(async () => {
  ;({ app, prisma, storage, clock } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z') // mốc 2026-09-08T17:00:00Z
})

async function seed() {
  const A = await createClass(prisma, '10A1')
  const an = await createUser(prisma, { classId: A.id })
  const at = (s: string) => ({ createdAt: new Date(s) })
  const old = await createAnnouncement(prisma, at('2026-09-08T16:59:59Z'))
  const edge = await createAnnouncement(prisma, at('2026-09-08T17:00:00Z'))
  await prisma.announcementRead.createMany({
    data: [
      { announcementId: old.id, userId: an.id },
      { announcementId: edge.id, userId: an.id }
    ]
  })
  const pinnedOld = await createAnnouncement(prisma, {
    pinned: true,
    ...at('2026-01-01T00:00:00Z')
  })
  const classOld = await createAnnouncement(prisma, {
    classId: A.id,
    ...at('2026-06-01T00:00:00Z')
  })
  const fresh = await createAnnouncement(prisma, { createdAt: clock.now() })
  return { old, edge, pinnedOld, classOld, fresh }
}

describe('purgeOldAnnouncements', () => {
  it('xóa quá 3 tháng (kể cả ghim) cùng lượt đọc, giữ biên', async () => {
    const s = await seed()
    expect(await purgeOldAnnouncements(prisma, clock.now())).toBe(3)
    const ids = (await prisma.announcement.findMany()).map((r) => r.id).sort()
    expect(ids).toEqual([s.edge.id, s.fresh.id].sort())
    const reads = await prisma.announcementRead.findMany()
    expect(reads.map((r) => r.announcementId)).toEqual([s.edge.id])
  })

  it('mốc theo ngày VN: 23:59:59 giữ, 00:00 VN hôm sau xóa biên', async () => {
    const s = await seed()
    await purgeOldAnnouncements(prisma, clock.now())
    clock.set('2026-12-09T16:59:59Z')
    expect(await purgeOldAnnouncements(prisma, clock.now())).toBe(0)
    expect(await prisma.announcement.findUnique({ where: { id: s.edge.id } })).not.toBeNull()
    clock.set('2026-12-09T17:00:00Z') // mốc 2026-09-09T17:00:00Z
    expect(await purgeOldAnnouncements(prisma, clock.now())).toBe(1)
    expect(await prisma.announcement.findUnique({ where: { id: s.edge.id } })).toBeNull()
  })

  it('dọn file của thông báo đã xóa; giữ file của thông báo còn tồn tại (kể cả đang tải lên)', async () => {
    const an = await createAnnouncement(prisma, { createdAt: clock.now() })
    const goneId = '00000000-0000-4000-8000-000000000001'
    await storage.put(`announcements/${an.id}/a.pdf`, new Uint8Array([1]), 'application/pdf')
    // đã put nhưng chưa ghi bản ghi đính kèm (đang tải lên) ⇒ phải giữ
    await storage.put(
      `announcements/${an.id}/uploading.pdf`,
      new Uint8Array([4]),
      'application/pdf'
    )
    await storage.put(`announcements/${goneId}/b.pdf`, new Uint8Array([2]), 'application/pdf')
    await storage.put('announcements/khong-hop-le/c.pdf', new Uint8Array([5]), 'application/pdf')
    await storage.put('evaluations/2026/12/x.jpg', new Uint8Array([3]), 'image/jpeg')
    expect(await sweepOrphanAnnouncementFiles(prisma, storage)).toBe(2)
    expect(storage.keys().sort()).toEqual(
      [
        `announcements/${an.id}/a.pdf`,
        `announcements/${an.id}/uploading.pdf`,
        'evaluations/2026/12/x.jpg'
      ].sort()
    )
  })

  it('runRetention ghi results.announcements', async () => {
    await seed()
    const r = await runRetention({
      prisma,
      storage,
      clock,
      logger: { info: vi.fn(), warn: vi.fn() }
    })
    expect(r.results.announcements).toBe(3)
    expect(announcementsStep.name).toBe('announcements')
  })
})
