import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createClass, createLeave, createPushSubscription, createUser } from '../helpers/factories'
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

const T = { plannedOutAt: '2026-12-09T08:00:00Z', plannedReturnAt: '2026-12-09T11:00:00Z' }

async function who(o: Parameters<typeof createActor>[2]) {
  const a = await createActor(app, prisma, o)
  const sub = await createPushSubscription(prisma, a.user.id)
  return { ...a, endpoint: sub.endpoint }
}

export async function setup() {
  const gv = await who({ role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
  const gvB = await who({ role: 'HOMEROOM_TEACHER', fullName: 'GV Hai' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const C = await createClass(prisma, '10A3')
  const lt = await who({ classId: A.id, fullName: 'Lớp Trưởng' })
  await prisma.class.update({ where: { id: A.id }, data: { monitorId: lt.user.id } })
  const an = await who({ classId: A.id, fullName: 'Lò Văn An' })
  const binh = await who({ classId: A.id, fullName: 'Nguyễn Thị Bình' })
  const chi = await who({ classId: B.id, fullName: 'Chi B' })
  const dung = await who({ classId: C.id, fullName: 'Dung C' })
  const ad = await who({ role: 'ADMIN', fullName: 'Admin' })
  const vp = await who({ role: 'VICE_PRINCIPAL', fullName: 'Phó HT' })
  const gvt = await who({ role: 'TEACHER', fullName: 'GV Thường' })
  const bv = await who({ role: 'GUARD', fullName: 'Bảo Vệ' })
  return { gv, gvB, A, B, C, lt, an, binh, chi, dung, ad, vp, gvt, bv }
}
type S = Awaited<ReturnType<typeof setup>>
const sentTo = (e: { endpoint: string }) => push.sent.filter((s) => s.endpoint === e.endpoint)

describe('POST /leave-requests', () => {
  it('HS tạo cho mình, báo GVCN', async () => {
    const s = await setup()
    const res = await s.an.api.post('/leave-requests', { reason: '  Về nhà lấy đồ  ', ...T })
    expect(res.statusCode).toBe(201)
    const b = res.json()
    expect(b).toMatchObject({
      status: 'PENDING',
      state: 'PENDING',
      reason: 'Về nhà lấy đồ',
      className: '10A1',
      createdByName: 'Lò Văn An',
      canCancel: true,
      canApprove: false,
      lateMinutes: 0
    })
    const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: b.id } })
    expect(row.classId).toBe(s.A.id)
    expect(row.createdAt.toISOString()).toBe('2026-12-09T02:00:00.000Z')
    expect(push.sent).toHaveLength(1)
    expect(push.sent[0]!.endpoint).toBe(s.gv.endpoint)
    expect(push.sent[0]!.message).toMatchObject({
      title: 'Đơn xin ra ngoài mới',
      body: 'Lò Văn An · 10A1 xin ra ngoài',
      url: '/hoc-vu/ra-vao-truong',
      tag: `leave-${b.id}`
    })
  })

  it('lớp không GVCN ⇒ báo Admin + Phó HT', async () => {
    const s = await setup()
    const res = await s.dung.api.post('/leave-requests', { reason: 'x', ...T })
    expect(res.statusCode).toBe(201)
    expect(push.sent.map((p) => p.endpoint).sort()).toEqual([s.ad.endpoint, s.vp.endpoint].sort())
  })

  it('Lớp trưởng tạo cho bạn cùng lớp', async () => {
    const s = await setup()
    const res = await s.lt.api.post('/leave-requests', {
      studentId: s.binh.user.id,
      reason: 'Đi khám',
      ...T
    })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ status: 'PENDING', createdByName: 'Lớp Trưởng' })
    expect(sentTo(s.binh)).toHaveLength(0)
    expect(sentTo(s.gv)).toHaveLength(1)
    const r2 = await s.lt.api.post('/leave-requests', {
      studentId: s.chi.user.id,
      reason: 'x',
      ...T
    })
    expect(r2.statusCode).toBe(403)
    expect(r2.json().error.code).toBe('student_not_in_scope')
    const r3 = await s.an.api.post('/leave-requests', {
      studentId: s.binh.user.id,
      reason: 'x',
      ...T
    })
    expect(r3.json().error.code).toBe('student_not_in_scope')
    const gone = await createUser(prisma, { classId: s.A.id, deletedAt: new Date() })
    const r4 = await s.lt.api.post('/leave-requests', { studentId: gone.id, reason: 'x', ...T })
    expect(r4.statusCode).toBe(404)
    expect(r4.json().error.code).toBe('student_not_found')
  })

  it('GVCN / Admin tạo hộ ⇒ tự duyệt', async () => {
    const s = await setup()
    const res = await s.gv.api.post('/leave-requests', {
      studentId: s.an.user.id,
      reason: 'x',
      ...T
    })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({
      status: 'APPROVED',
      decidedByName: 'GV Một',
      decidedAt: '2026-12-09T02:00:00.000Z'
    })
    expect(sentTo(s.an)).toHaveLength(1)
    expect(sentTo(s.an)[0]!.message).toMatchObject({
      title: 'Đơn ra ngoài đã được duyệt',
      body: 'Đơn của Lò Văn An'
    })
    expect(sentTo(s.gv)).toHaveLength(0)
    const r2 = await s.gv.api.post('/leave-requests', {
      studentId: s.chi.user.id,
      reason: 'x',
      ...T
    })
    expect(r2.json().error.code).toBe('student_not_in_scope')
    const r3 = await s.ad.api.post('/leave-requests', {
      studentId: s.chi.user.id,
      reason: 'x',
      ...T
    })
    expect(r3.statusCode).toBe(201)
    expect(r3.json().status).toBe('APPROVED')
    for (const w of [s.gvt, s.bv]) {
      const r = await w.api.post('/leave-requests', { studentId: s.an.user.id, reason: 'x', ...T })
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden')
    }
  })

  it('biên giờ', async () => {
    const s = await setup()
    const post = (o: Record<string, string>) =>
      s.an.api.post('/leave-requests', { reason: 'x', ...T, ...o })
    let r = await post({ plannedReturnAt: T.plannedOutAt })
    expect(r.statusCode).toBe(400)
    expect(r.json().error).toMatchObject({
      code: 'invalid_leave_times',
      message: 'Giờ về phải sau giờ đi',
      details: { reason: 'return_before_out' }
    })
    r = await post({ plannedOutAt: '2026-12-09T00:59:59Z' })
    expect(r.json().error.details.reason).toBe('out_in_past')
    r = await post({ plannedOutAt: '2026-12-09T01:00:00Z' })
    expect(r.statusCode).toBe(201)
    r = await post({
      plannedOutAt: '2027-01-08T02:00:01Z',
      plannedReturnAt: '2027-01-08T05:00:00Z'
    })
    expect(r.json().error.details.reason).toBe('out_too_far')
    r = await post({
      plannedOutAt: '2027-01-08T02:00:00Z',
      plannedReturnAt: '2027-01-08T05:00:00Z'
    })
    expect(r.statusCode).toBe(201)
    r = await post({
      plannedOutAt: '2026-12-09T03:00:00Z',
      plannedReturnAt: '2026-12-16T03:00:01Z'
    })
    expect(r.json().error.details.reason).toBe('too_long')
    r = await post({
      plannedOutAt: '2026-12-09T03:00:00Z',
      plannedReturnAt: '2026-12-16T03:00:00Z'
    })
    expect(r.statusCode).toBe(201)
    r = await post({ reason: '   ' })
    expect(r.json().error.code).toBe('validation_failed')
  })

  it('tối đa 5 đơn mở, chỉ tính đơn chưa hết hạn', async () => {
    const s = await setup()
    const mk = (o: Partial<Parameters<typeof createLeave>[1]>) =>
      createLeave(prisma, { studentId: s.an.user.id, classId: s.A.id, ...o })
    const rows = [
      await mk({}),
      await mk({}),
      await mk({}),
      await mk({ status: 'APPROVED' }),
      await mk({ status: 'APPROVED' })
    ]
    await mk({ status: 'APPROVED', outAt: new Date('2026-12-09T01:30:00Z') }) // đang ở ngoài: không tính
    let r = await s.an.api.post('/leave-requests', { reason: 'x', ...T })
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('too_many_open_leaves')
    await prisma.leaveRequest.update({
      where: { id: rows[0]!.id },
      data: {
        plannedOutAt: new Date('2026-12-09T00:00:00Z'),
        plannedReturnAt: new Date('2026-12-09T01:00:00Z')
      }
    })
    r = await s.an.api.post('/leave-requests', { reason: 'x', ...T })
    expect(r.statusCode).toBe(201)
  })

  it('hai POST song song khi còn 4 đơn mở ⇒ [201, 409]', async () => {
    const s = await setup()
    for (let i = 0; i < 4; i++)
      await createLeave(prisma, { studentId: s.an.user.id, classId: s.A.id })
    const rs = await Promise.all([
      s.an.api.post('/leave-requests', { reason: 'x', ...T }),
      s.an.api.post('/leave-requests', { reason: 'y', ...T })
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409])
  })

  it('push lỗi không làm hỏng', async () => {
    const s = await setup()
    push.throwing.add(s.gv.endpoint)
    const r = await s.an.api.post('/leave-requests', { reason: 'x', ...T })
    expect(r.statusCode).toBe(201)
  })
})

async function pendingFor(
  s: S,
  over: Parameters<typeof createLeave>[1] extends infer P ? Partial<P> : never = {}
) {
  return createLeave(prisma, {
    studentId: s.binh.user.id,
    classId: s.A.id,
    createdById: s.lt.user.id,
    createdByName: 'Lớp Trưởng',
    ...over
  })
}

describe('approve / reject', () => {
  it('duyệt', async () => {
    const s = await setup()
    const l = await pendingFor(s)
    const r = await s.gv.api.post(`/leave-requests/${l.id}/approve`, {})
    expect(r.statusCode).toBe(200)
    expect(r.json().status).toBe('APPROVED')
    expect(sentTo(s.binh)).toHaveLength(1)
    expect(sentTo(s.lt)).toHaveLength(1)
    expect(sentTo(s.gv)).toHaveLength(0)
    const r2 = await s.gv.api.post(`/leave-requests/${l.id}/approve`, {})
    expect(r2.statusCode).toBe(409)
    expect(r2.json().error.code).toBe('leave_not_pending')
    const l2 = await pendingFor(s)
    for (const w of [s.gvB, s.gvt]) {
      const x = await w.api.post(`/leave-requests/${l2.id}/approve`, {})
      expect(x.statusCode).toBe(403)
      expect(x.json().error.code).toBe('forbidden')
    }
  })

  it('hết hạn: không duyệt được, từ chối được', async () => {
    const s = await setup()
    const l = await pendingFor(s, {
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:00:00Z')
    })
    const r = await s.gv.api.post(`/leave-requests/${l.id}/approve`, {})
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('leave_expired')
    const x = await s.gv.api.post(`/leave-requests/${l.id}/reject`, { note: 'Quá giờ' })
    expect(x.statusCode).toBe(200)
  })

  it('từ chối cần ghi chú', async () => {
    const s = await setup()
    const l = await pendingFor(s)
    const bad = await s.gv.api.post(`/leave-requests/${l.id}/reject`, {})
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('validation_failed')
    const ok = await s.gv.api.post(`/leave-requests/${l.id}/reject`, {
      note: 'Không có phụ huynh đón'
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ status: 'REJECTED', decisionNote: 'Không có phụ huynh đón' })
    expect(sentTo(s.binh)[0]!.message.title).toBe('Đơn ra ngoài bị từ chối')
  })
})

describe('cancel', () => {
  it('HS hủy đơn PENDING của mình, không ai nhận push', async () => {
    const s = await setup()
    const l = await createLeave(prisma, {
      studentId: s.an.user.id,
      classId: s.A.id,
      createdById: s.an.user.id
    })
    const r = await s.an.api.post(`/leave-requests/${l.id}/cancel`)
    expect(r.statusCode).toBe(200)
    expect(r.json().status).toBe('CANCELLED')
    expect(push.sent).toHaveLength(0)
    const l2 = await createLeave(prisma, {
      studentId: s.an.user.id,
      classId: s.A.id,
      status: 'APPROVED'
    })
    const r2 = await s.an.api.post(`/leave-requests/${l2.id}/cancel`)
    expect(r2.statusCode).toBe(409)
    expect(r2.json().error.code).toBe('leave_not_cancellable')
    const x = await s.chi.api.post(`/leave-requests/${l2.id}/cancel`)
    expect(x.statusCode).toBe(403)
  })

  it('HS hủy đơn do Lớp trưởng tạo cho mình', async () => {
    const s = await setup()
    const l = await pendingFor(s)
    expect((await s.binh.api.post(`/leave-requests/${l.id}/cancel`)).statusCode).toBe(200)
  })

  it('GVCN thu hồi đơn đã duyệt chưa ra; không thu hồi đang ở ngoài / ad-hoc', async () => {
    const s = await setup()
    const l = await createLeave(prisma, {
      studentId: s.an.user.id,
      classId: s.A.id,
      status: 'APPROVED'
    })
    const r = await s.gv.api.post(`/leave-requests/${l.id}/cancel`)
    expect(r.statusCode).toBe(200)
    expect(sentTo(s.an)[0]!.message.title).toBe('Đơn ra ngoài bị thu hồi')
    const out = await createLeave(prisma, {
      studentId: s.an.user.id,
      classId: s.A.id,
      status: 'APPROVED',
      outAt: new Date('2026-12-09T01:30:00Z')
    })
    expect((await s.gv.api.post(`/leave-requests/${out.id}/cancel`)).statusCode).toBe(409)
    const adhoc = await createLeave(prisma, {
      studentId: s.binh.user.id,
      classId: s.A.id,
      isAdHoc: true
    })
    expect((await s.gv.api.post(`/leave-requests/${adhoc.id}/cancel`)).statusCode).toBe(409)
  })

  it('đua duyệt vs hủy ⇒ [200, 409]', async () => {
    const s = await setup()
    const l = await createLeave(prisma, {
      studentId: s.an.user.id,
      classId: s.A.id,
      createdById: s.an.user.id
    })
    const rs = await Promise.all([
      s.gv.api.post(`/leave-requests/${l.id}/approve`, {}),
      s.an.api.post(`/leave-requests/${l.id}/cancel`)
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409])
    const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: l.id } })
    expect(row.status).toBe(rs[0]!.statusCode === 200 ? 'APPROVED' : 'CANCELLED')
  })
})

describe('GET /leave-requests/students', () => {
  it('phạm vi và tìm kiếm', async () => {
    const s = await setup()
    let r = await s.lt.api.get('/leave-requests/students')
    expect(
      r
        .json()
        .map((x: { fullName: string }) => x.fullName)
        .sort()
    ).toEqual(['Lò Văn An', 'Nguyễn Thị Bình'].sort())
    expect(Object.keys(r.json()[0]).sort()).toEqual(['className', 'fullName', 'id'])
    r = await s.lt.api.get('/leave-requests/students?q=BINH')
    expect(r.json()).toHaveLength(1)
    r = await s.gv.api.get('/leave-requests/students')
    expect(r.json()).toHaveLength(3)
    for (const w of [s.bv, s.ad]) {
      const names = (await w.api.get('/leave-requests/students'))
        .json()
        .map((x: { fullName: string }) => x.fullName)
      expect(names).toContain('Chi B')
      expect(names).toContain('Dung C')
    }
    for (let i = 0; i < 25; i++)
      await createUser(prisma, { classId: s.A.id, fullName: `Học Sinh ${i}` })
    expect((await s.ad.api.get('/leave-requests/students')).json()).toHaveLength(20)
    expect((await s.an.api.get('/leave-requests/students')).statusCode).toBe(403)
    expect((await s.gvt.api.get('/leave-requests/students')).statusCode).toBe(403)
  })
})
