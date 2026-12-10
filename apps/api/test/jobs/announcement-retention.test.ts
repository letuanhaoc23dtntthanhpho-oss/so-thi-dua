import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createAnnouncement, createClass, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage/in-memory'
import { announcementsStep, purgeOldAnnouncements } from '../../src/jobs/announcement-retention'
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
