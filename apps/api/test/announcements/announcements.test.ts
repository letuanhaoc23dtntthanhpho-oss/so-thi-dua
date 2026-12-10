import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAnnouncement, createClass, createPushSubscription } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push/fake'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let push: FakePush

beforeAll(async () => {
  ;({ app, prisma, clock, push } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  push.sent = []
  push.throwing.clear()
})

async function actorWithSub(overrides: Parameters<typeof createActor>[2]) {
  const a = await createActor(app, prisma, overrides)
  const sub = await createPushSubscription(prisma, a.user.id)
  return { ...a, endpoint: sub.endpoint }
}

async function setup() {
  const gv = await actorWithSub({ role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2')
  const an = await actorWithSub({ classId: A.id })
  const binh = await actorWithSub({ classId: A.id })
  const chi = await actorWithSub({ classId: B.id })
  const khoa = await actorWithSub({ classId: A.id })
  await prisma.user.update({
    where: { id: khoa.user.id },
    data: { lockedAt: new Date('2026-12-01T00:00:00Z') }
  })
  const ad = await actorWithSub({ role: 'ADMIN', fullName: 'Quản Trị' })
  const gvt = await actorWithSub({ role: 'TEACHER', fullName: 'GV Thường' })
  const bv = await actorWithSub({ role: 'GUARD' })
  return { gv, A, B, an, binh, chi, khoa, ad, gvt, bv }
}

const endpoints = (...xs: { endpoint: string }[]) => xs.map((x) => x.endpoint).sort()
const sentTo = () => push.sent.map((s) => s.endpoint).sort()

describe('POST /announcements', () => {
  it('Quản lý đăng cả trường và đẩy push tới đúng người', async () => {
    const s = await setup()
    const res = await s.ad.api.post('/announcements', {
      title: 'Nghỉ lễ',
      body: 'Toàn trường nghỉ ngày 1/1',
      priority: 'HIGH',
      pinned: true
    })
    expect(res.statusCode).toBe(201)
    const dto = res.json()
    expect(dto).toMatchObject({
      classId: null,
      className: null,
      authorName: 'Quản Trị',
      read: false,
      canEdit: true,
      createdAt: '2026-12-09T02:00:00.000Z'
    })
    expect(sentTo()).toEqual(endpoints(s.gv, s.an, s.binh, s.chi, s.gvt))
    expect(push.sent[0]!.message).toEqual({
      title: 'Thông báo mới',
      body: 'Nghỉ lễ',
      url: '/hoc-vu/thong-bao',
      tag: `announcement-${dto.id}`
    })
  })

  it('GV đăng cho một lớp; cả trường bị 403', async () => {
    const s = await setup()
    const res = await s.gvt.api.post('/announcements', {
      title: 'Mang sách',
      body: 'Mang sách Toán',
      classId: s.A.id
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().className).toBe('10A1')
    expect(sentTo()).toEqual(endpoints(s.an, s.binh, s.gv))

    const all = await s.gvt.api.post('/announcements', { title: 'x', body: 'y' })
    expect(all.statusCode).toBe(403)
    expect(all.json().error.code).toBe('forbidden')
    expect(all.json().error.message).toBe('Chỉ Quản lý được đăng thông báo cả trường')
  })

  it('lớp đã xóa hoặc không có ⇒ 400 class_not_found', async () => {
    const s = await setup()
    await prisma.class.update({ where: { id: s.B.id }, data: { deletedAt: new Date() } })
    for (const classId of [s.B.id, randomUUID()]) {
      const res = await s.gvt.api.post('/announcements', { title: 'x', body: 'y', classId })
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('class_not_found')
    }
  })

  it('HS ⇒ 403; tiêu đề quá dài ⇒ 400', async () => {
    const s = await setup()
    expect((await s.an.api.post('/announcements', { title: 'x', body: 'y' })).statusCode).toBe(403)
    const res = await s.ad.api.post('/announcements', { title: 'a'.repeat(201), body: 'y' })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_failed')
  })

  it('push ném lỗi vẫn 201', async () => {
    const s = await setup()
    push.throwing.add(s.an.endpoint)
    const res = await s.ad.api.post('/announcements', { title: 'x', body: 'y' })
    expect(res.statusCode).toBe(201)
  })
})

describe('GET /announcements', () => {
  it('phạm vi theo vai trò, thứ tự và unreadCount', async () => {
    const s = await setup()
    const all = await createAnnouncement(prisma, {
      title: 'Cả trường cũ',
      createdAt: new Date('2026-12-01T00:00:00Z'),
      pinned: true
    })
    const a1 = await createAnnouncement(prisma, {
      title: 'Lớp A',
      classId: s.A.id,
      createdAt: new Date('2026-12-08T00:00:00Z')
    })
    const b1 = await createAnnouncement(prisma, {
      title: 'Lớp B',
      classId: s.B.id,
      createdAt: new Date('2026-12-07T00:00:00Z')
    })
    const all2 = await createAnnouncement(prisma, {
      title: 'Cả trường mới',
      createdAt: new Date('2026-12-05T00:00:00Z')
    })

    const an = (await s.an.api.get('/announcements')).json()
    expect(an.items.map((x: { id: string }) => x.id)).toEqual([all.id, a1.id, all2.id])
    expect(an.total).toBe(3)
    expect(an.unreadCount).toBe(3)
    expect(an.items.every((x: { read: boolean }) => !x.read)).toBe(true)

    const gvt = (await s.gvt.api.get('/announcements')).json()
    expect(gvt.items.map((x: { id: string }) => x.id)).toEqual([all.id, a1.id, b1.id, all2.id])
    expect(gvt.total).toBe(4)

    const res = await s.bv.api.get('/announcements')
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('forbidden')
  })

  it('canEdit: tác giả hoặc Quản lý', async () => {
    const s = await setup()
    const mine = await createAnnouncement(prisma, { authorId: s.gvt.user.id, classId: s.A.id })
    const theirs = await createAnnouncement(prisma, { authorId: s.ad.user.id })
    const gvt = (await s.gvt.api.get('/announcements')).json()
    const byId = Object.fromEntries(
      gvt.items.map((x: { id: string; canEdit: boolean }) => [x.id, x.canEdit])
    )
    expect(byId[mine.id]).toBe(true)
    expect(byId[theirs.id]).toBe(false)
    const ad = (await s.ad.api.get('/announcements')).json()
    expect(ad.items.every((x: { canEdit: boolean }) => x.canEdit)).toBe(true)
  })
})

describe('POST /announcements/read-all', () => {
  it('đánh dấu đã đọc trong phạm vi, idempotent', async () => {
    const s = await setup()
    await createAnnouncement(prisma)
    const a1 = await createAnnouncement(prisma, { classId: s.A.id })
    await createAnnouncement(prisma, { classId: s.B.id })

    expect((await s.an.api.post('/announcements/read-all')).statusCode).toBe(204)
    const after = (await s.an.api.get('/announcements')).json()
    expect(after.unreadCount).toBe(0)
    expect(after.items.every((x: { read: boolean }) => x.read)).toBe(true)
    const row = await prisma.announcementRead.findFirst({ where: { userId: s.an.user.id } })
    expect(row!.readAt.toISOString()).toBe('2026-12-09T02:00:00.000Z')
    expect((await s.an.api.post('/announcements/read-all')).statusCode).toBe(204)

    expect((await s.ad.api.post('/announcements', { title: 'Mới', body: 'y' })).statusCode).toBe(
      201
    )
    expect((await s.an.api.get('/announcements')).json().unreadCount).toBe(1)

    // chi (lớp B) không bị đánh dấu bài lớp A
    expect((await s.chi.api.post('/announcements/read-all')).statusCode).toBe(204)
    expect(
      await prisma.announcementRead.count({
        where: { userId: s.chi.user.id, announcementId: a1.id }
      })
    ).toBe(0)
  })
})

describe('PATCH /announcements/:id', () => {
  it('tác giả sửa, không push lại, giữ lượt đọc', async () => {
    const s = await setup()
    const created = (
      await s.gvt.api.post('/announcements', { title: 'Mang sách', body: 'y', classId: s.A.id })
    ).json()
    await s.an.api.post('/announcements/read-all')
    push.sent = []
    const res = await s.gvt.api.patch(`/announcements/${created.id}`, { title: 'Mang sách Toán' })
    expect(res.statusCode).toBe(200)
    expect(res.json().title).toBe('Mang sách Toán')
    expect(push.sent).toHaveLength(0)
    const an = (await s.an.api.get('/announcements')).json()
    expect(an.items.find((x: { id: string }) => x.id === created.id).read).toBe(true)
  })

  it('quyền và kiểm tra đầu vào', async () => {
    const s = await setup()
    const mine = (
      await s.gvt.api.post('/announcements', { title: 'T', body: 'y', classId: s.A.id })
    ).json()
    expect((await s.gv.api.patch(`/announcements/${mine.id}`, { title: 'Z' })).statusCode).toBe(403)
    expect((await s.ad.api.patch(`/announcements/${mine.id}`, { title: 'Z' })).statusCode).toBe(200)
    const toAll = await s.gvt.api.patch(`/announcements/${mine.id}`, { classId: null })
    expect(toAll.statusCode).toBe(403)
    expect((await s.gvt.api.patch(`/announcements/${mine.id}`, {})).statusCode).toBe(400)
    const missing = await s.ad.api.patch(`/announcements/${randomUUID()}`, { title: 'Z' })
    expect(missing.statusCode).toBe(404)
    expect(missing.json().error.message).toBe('Không tìm thấy thông báo')
  })
})

describe('DELETE /announcements/:id', () => {
  it('chỉ tác giả/Quản lý xóa, lượt đọc xóa theo', async () => {
    const s = await setup()
    const mine = (
      await s.gvt.api.post('/announcements', { title: 'T', body: 'y', classId: s.A.id })
    ).json()
    await s.an.api.post('/announcements/read-all')
    expect(await prisma.announcementRead.count({ where: { announcementId: mine.id } })).toBe(1)
    expect((await s.gv.api.delete(`/announcements/${mine.id}`)).statusCode).toBe(403)
    expect((await s.gvt.api.delete(`/announcements/${mine.id}`)).statusCode).toBe(204)
    expect(await prisma.announcementRead.count({ where: { announcementId: mine.id } })).toBe(0)
    expect((await s.gvt.api.delete(`/announcements/${randomUUID()}`)).statusCode).toBe(404)
  })
})
