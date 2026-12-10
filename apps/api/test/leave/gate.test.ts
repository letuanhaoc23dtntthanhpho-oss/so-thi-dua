import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createClass, createLeave, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock

beforeAll(async () => {
  ;({ app, prisma, clock } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
})

const d = (s: string) => new Date(s)

async function setup() {
  const gv = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
  const gvB = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'GV Hai' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const C = await createClass(prisma, '10A3')
  const an = await createActor(app, prisma, { classId: A.id, fullName: 'Lò Văn An' })
  const lt = await createActor(app, prisma, { classId: A.id, fullName: 'Lớp Trưởng' })
  const binh = await createActor(app, prisma, { classId: A.id, fullName: 'Nguyễn Thị Bình' })
  const em = await createActor(app, prisma, { classId: A.id, fullName: 'Em A' })
  const chi = await createActor(app, prisma, { classId: B.id, fullName: 'Chi B' })
  const dung = await createActor(app, prisma, { classId: C.id, fullName: 'Dung C' })
  const ad = await createActor(app, prisma, { role: 'ADMIN', fullName: 'Admin' })
  const gvt = await createActor(app, prisma, { role: 'TEACHER', fullName: 'GV Thường' })
  const bv = await createActor(app, prisma, { role: 'GUARD', fullName: 'Bảo Vệ' })
  const bv2 = await createActor(app, prisma, { role: 'GUARD', fullName: 'Bảo Vệ Hai' })
  return { gv, gvB, A, B, C, an, lt, binh, em, chi, dung, ad, gvt, bv, bv2 }
}
type S = Awaited<ReturnType<typeof setup>>

const approved = (
  s: { user: { id: string } },
  o: Partial<Parameters<typeof createLeave>[1]> = {}
) => createLeave(prisma, { studentId: s.user.id, status: 'APPROVED', ...o })

async function fixtures(s: S) {
  const L1 = await approved(s.an, {
    plannedOutAt: d('2026-12-09T03:00:00Z'),
    plannedReturnAt: d('2026-12-09T05:00:00Z'),
    reason: 'bí mật'
  })
  const L2 = await approved(s.chi, {
    plannedOutAt: d('2026-12-09T09:30:00Z'),
    plannedReturnAt: d('2026-12-09T12:00:00Z')
  })
  const L3 = await approved(s.binh, {
    plannedOutAt: d('2026-12-10T01:00:00Z'),
    plannedReturnAt: d('2026-12-10T03:00:00Z')
  })
  const L4 = await createLeave(prisma, {
    studentId: s.binh.user.id,
    status: 'PENDING',
    plannedOutAt: d('2026-12-09T03:00:00Z'),
    plannedReturnAt: d('2026-12-09T05:00:00Z')
  })
  const L5 = await approved(s.dung, {
    plannedOutAt: d('2026-12-08T23:00:00Z'),
    plannedReturnAt: d('2026-12-09T01:00:00Z'),
    outAt: d('2026-12-09T00:00:00Z')
  })
  const L6 = await approved(s.lt, {
    plannedOutAt: d('2026-12-09T01:00:00Z'),
    plannedReturnAt: d('2026-12-09T06:00:00Z'),
    outAt: d('2026-12-09T01:30:00Z')
  })
  const L7 = await approved(s.em, {
    plannedOutAt: d('2026-12-08T12:00:00Z'),
    plannedReturnAt: d('2026-12-10T10:00:00Z')
  })
  const em2 = await createUser(prisma, { classId: s.A.id, fullName: 'Em Hai' })
  const L8 = await approved(
    { user: em2 },
    { plannedOutAt: d('2026-12-09T16:59:59Z'), plannedReturnAt: d('2026-12-10T03:00:00Z') }
  )
  const em3 = await createUser(prisma, { classId: s.A.id, fullName: 'Em Ba' })
  const L9 = await approved(
    { user: em3 },
    { plannedOutAt: d('2026-12-09T17:00:00Z'), plannedReturnAt: d('2026-12-10T03:00:00Z') }
  )
  return { L1, L2, L3, L4, L5, L6, L7, L8, L9 }
}

const ids = (xs: { id: string }[]) => xs.map((x) => x.id)

describe('GET /leave-requests/gate', () => {
  it('Bảo vệ: outside / today đúng thứ tự, ẩn lý do', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const res = await s.bv.api.get('/leave-requests/gate')
    expect(res.statusCode).toBe(200)
    const b = res.json()
    expect(ids(b.outside)).toEqual([f.L5.id, f.L6.id])
    expect(ids(b.today)).toEqual([f.L7.id, f.L1.id, f.L2.id, f.L8.id])
    for (const x of [...b.outside, ...b.today]) {
      expect(x.reason).toBeNull()
      expect(x.decisionNote).toBeNull()
    }
    const l5 = b.outside[0]
    expect(l5).toMatchObject({ state: 'OVERDUE', lateMinutes: 60 })
    const byId = (id: string) => b.today.find((x: { id: string }) => x.id === id)
    expect(byId(f.L2.id).canConfirmOut).toBe(false)
    expect(byId(f.L1.id).canConfirmOut).toBe(true)
  })

  it('tìm theo tên không dấu và theo lớp', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const r1 = (await s.bv.api.get('/leave-requests/gate?q=lo van')).json()
    expect(ids(r1.today)).toEqual([f.L1.id])
    const r2 = (await s.bv.api.get('/leave-requests/gate?q=10A2')).json()
    expect(ids(r2.today)).toEqual([f.L2.id])
  })

  it('GVCN chỉ thấy lớp mình và có lý do; người khác 403', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const res = await s.gv.api.get('/leave-requests/gate')
    const b = res.json()
    expect(ids(b.today)).not.toContain(f.L2.id)
    expect(ids(b.outside)).toEqual([f.L6.id])
    expect(b.today.find((x: { id: string }) => x.id === f.L1.id).reason).toBe('bí mật')
    expect((await s.gvt.api.get('/leave-requests/gate')).statusCode).toBe(403)
    expect((await s.an.api.get('/leave-requests/gate')).statusCode).toBe(403)
    expect((await s.ad.api.get('/leave-requests/gate')).statusCode).toBe(200)
  })
})

describe('POST /leave-requests/:id/out', () => {
  it('Đã ra thành công, ẩn lý do cho Bảo vệ', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const res = await s.bv.api.post(`/leave-requests/${f.L1.id}/out`)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      state: 'OUT',
      outAt: '2026-12-09T02:00:00.000Z',
      outConfirmedByName: 'Bảo Vệ',
      reason: null,
      canUndoOut: true
    })
  })

  it('biên 60 phút trước giờ đi', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const early = await s.bv.api.post(`/leave-requests/${f.L2.id}/out`)
    expect(early.statusCode).toBe(409)
    expect(early.json().error.code).toBe('leave_not_started')
    clock.set('2026-12-09T08:29:59Z')
    expect((await s.bv.api.post(`/leave-requests/${f.L2.id}/out`)).statusCode).toBe(409)
    clock.set('2026-12-09T08:30:00Z')
    expect((await s.bv.api.post(`/leave-requests/${f.L2.id}/out`)).statusCode).toBe(200)
  })

  it('chưa duyệt, hết hạn, đã ra, GVCN lớp khác', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const r4 = await s.bv.api.post(`/leave-requests/${f.L4.id}/out`)
    expect(r4.json().error.code).toBe('leave_not_approved')
    const exp = await approved(s.binh, {
      plannedOutAt: d('2026-12-09T00:00:00Z'),
      plannedReturnAt: d('2026-12-09T01:00:00Z')
    })
    const re = await s.bv.api.post(`/leave-requests/${exp.id}/out`)
    expect(re.statusCode).toBe(409)
    expect(re.json().error.code).toBe('leave_expired')
    expect((await s.bv.api.post(`/leave-requests/${f.L1.id}/out`)).statusCode).toBe(200)
    const L10 = await approved(s.an, {
      plannedOutAt: d('2026-12-09T03:00:00Z'),
      plannedReturnAt: d('2026-12-09T05:00:00Z')
    })
    const r10 = await s.bv.api.post(`/leave-requests/${L10.id}/out`)
    expect(r10.statusCode).toBe(409)
    expect(r10.json().error.code).toBe('student_already_out')
    const g = await s.gvB.api.post(`/leave-requests/${f.L7.id}/out`)
    expect(g.statusCode).toBe(403)
    expect(g.json().error.code).toBe('forbidden')
    expect((await s.gvt.api.post(`/leave-requests/${f.L7.id}/out`)).statusCode).toBe(403)
    expect(
      (await s.bv.api.post('/leave-requests/00000000-0000-4000-8000-000000000000/out')).statusCode
    ).toBe(404)
  })

  it('hai đơn của cùng một HS bấm song song ⇒ [200, 409]', async () => {
    const s = await setup()
    const a = await approved(s.binh, {
      plannedOutAt: d('2026-12-09T03:00:00Z'),
      plannedReturnAt: d('2026-12-09T05:00:00Z')
    })
    const b = await approved(s.binh, {
      plannedOutAt: d('2026-12-09T03:00:00Z'),
      plannedReturnAt: d('2026-12-09T06:00:00Z')
    })
    const res = await Promise.all([
      s.bv.api.post(`/leave-requests/${a.id}/out`),
      s.bv2.api.post(`/leave-requests/${b.id}/out`)
    ])
    expect(res.map((r) => r.statusCode).sort()).toEqual([200, 409])
    expect(
      await prisma.leaveRequest.count({
        where: { studentId: s.binh.user.id, outAt: { not: null }, returnedAt: null }
      })
    ).toBe(1)
  })

  it('hai Bảo vệ bấm cùng một đơn song song ⇒ [200, 409]', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const res = await Promise.all([
      s.bv.api.post(`/leave-requests/${f.L1.id}/out`),
      s.bv2.api.post(`/leave-requests/${f.L1.id}/out`)
    ])
    expect(res.map((r) => r.statusCode).sort()).toEqual([200, 409])
  })
})

describe('POST /leave-requests/:id/return', () => {
  async function out(s: S, id: string) {
    expect((await s.bv.api.post(`/leave-requests/${id}/out`)).statusCode).toBe(200)
  }

  it('về muộn 61 giây ⇒ 2 phút; lần 2 already_returned', async () => {
    const s = await setup()
    const f = await fixtures(s)
    await out(s, f.L1.id)
    clock.set('2026-12-09T05:01:01Z')
    const res = await s.bv.api.post(`/leave-requests/${f.L1.id}/return`, {})
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ state: 'RETURNED_LATE', lateMinutes: 2 })
    const again = await s.bv.api.post(`/leave-requests/${f.L1.id}/return`, {})
    expect(again.statusCode).toBe(409)
    expect(again.json().error.code).toBe('already_returned')
  })

  it('chưa ra ⇒ not_out; Bảo vệ gửi at ⇒ 403', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const r = await s.bv.api.post(`/leave-requests/${f.L4.id}/return`, {})
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('not_out')
    const at = await s.bv.api.post(`/leave-requests/${f.L6.id}/return`, {
      at: '2026-12-09T01:40:00Z'
    })
    expect(at.statusCode).toBe(403)
    expect(at.json().error.code).toBe('forbidden')
  })

  it('GVCN nhập at; at ngoài [outAt, now] ⇒ 400', async () => {
    const s = await setup()
    const f = await fixtures(s)
    for (const bad of ['2026-12-09T01:29:59Z', '2026-12-09T02:00:01Z']) {
      const r = await s.gv.api.post(`/leave-requests/${f.L6.id}/return`, { at: bad })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('invalid_return_time')
    }
    const ok = await s.gv.api.post(`/leave-requests/${f.L6.id}/return`, {
      at: '2026-12-09T01:40:00Z'
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({
      returnedAt: '2026-12-09T01:40:00.000Z',
      returnConfirmedByName: 'GV Một'
    })
    const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: f.L6.id } })
    expect(row.returnConfirmedAt?.toISOString()).toBe('2026-12-09T02:00:00.000Z')
  })
})

describe('POST /leave-requests/:id/undo', () => {
  it('hoàn tác Đã ra đúng 5 phút; 5 phút 1 giây ⇒ quá hạn', async () => {
    const s = await setup()
    const f = await fixtures(s)
    await s.bv.api.post(`/leave-requests/${f.L1.id}/out`)
    clock.advance(300_000)
    const u = await s.bv.api.post(`/leave-requests/${f.L1.id}/undo`, { step: 'out' })
    expect(u.statusCode).toBe(200)
    expect(u.json()).toMatchObject({ state: 'APPROVED', outAt: null })
    clock.set('2026-12-09T02:10:00Z')
    await s.bv.api.post(`/leave-requests/${f.L1.id}/out`)
    clock.advance(301_000)
    const late = await s.bv.api.post(`/leave-requests/${f.L1.id}/undo`, { step: 'out' })
    expect(late.statusCode).toBe(403)
    expect(late.json().error.code).toBe('undo_window_expired')
  })

  it('người khác ⇒ forbidden; chưa có gì ⇒ nothing_to_undo; đã về ⇒ already_returned', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const none = await s.bv.api.post(`/leave-requests/${f.L1.id}/undo`, { step: 'out' })
    expect(none.statusCode).toBe(409)
    expect(none.json().error.code).toBe('nothing_to_undo')
    await s.bv.api.post(`/leave-requests/${f.L1.id}/out`)
    const other = await s.bv2.api.post(`/leave-requests/${f.L1.id}/undo`, { step: 'out' })
    expect(other.statusCode).toBe(403)
    expect(other.json().error.code).toBe('forbidden')
    const nr = await s.bv.api.post(`/leave-requests/${f.L1.id}/undo`, { step: 'return' })
    expect(nr.statusCode).toBe(409)
    expect(nr.json().error.code).toBe('nothing_to_undo')
    await s.bv.api.post(`/leave-requests/${f.L1.id}/return`, {})
    const ar = await s.bv.api.post(`/leave-requests/${f.L1.id}/undo`, { step: 'out' })
    expect(ar.statusCode).toBe(409)
    expect(ar.json().error.code).toBe('already_returned')
  })

  it('hoàn tác Đã về giữ overdueNotifiedAt', async () => {
    const s = await setup()
    const f = await fixtures(s)
    const stamp = d('2026-12-09T01:35:00Z')
    await prisma.leaveRequest.update({ where: { id: f.L5.id }, data: { overdueNotifiedAt: stamp } })
    const r = await s.bv.api.post(`/leave-requests/${f.L5.id}/return`, {})
    expect(r.statusCode).toBe(200)
    const u = await s.bv.api.post(`/leave-requests/${f.L5.id}/undo`, { step: 'return' })
    expect(u.statusCode).toBe(200)
    expect(u.json().returnedAt).toBeNull()
    const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: f.L5.id } })
    expect(row.overdueNotifiedAt?.toISOString()).toBe(stamp.toISOString())
    expect(row.returnConfirmedByName).toBeNull()
  })
})

describe('HS đổi trạng thái khi đang ở ngoài', () => {
  it('khóa, xóa mềm HS và lớp ⇒ vẫn ở cổng và về được', async () => {
    const s = await setup()
    const f = await fixtures(s)
    await prisma.user.update({ where: { id: s.lt.user.id }, data: { lockedAt: new Date() } })
    await prisma.user.update({ where: { id: s.lt.user.id }, data: { deletedAt: new Date() } })
    await prisma.class.update({ where: { id: s.A.id }, data: { deletedAt: new Date() } })
    const g = (await s.bv.api.get('/leave-requests/gate')).json()
    expect(ids(g.outside)).toContain(f.L6.id)
    const r = await s.bv.api.post(`/leave-requests/${f.L6.id}/return`, {})
    expect(r.statusCode).toBe(200)
  })

  it('HS chuyển lớp ⇒ GVCN lớp cũ vẫn thấy, lớp mới không', async () => {
    const s = await setup()
    const f = await fixtures(s)
    await s.bv.api.post(`/leave-requests/${f.L1.id}/out`)
    await prisma.user.update({ where: { id: s.an.user.id }, data: { classId: s.B.id } })
    expect(ids((await s.gv.api.get('/leave-requests/gate')).json().outside)).toContain(f.L1.id)
    expect(ids((await s.gvB.api.get('/leave-requests/gate')).json().outside)).not.toContain(f.L1.id)
  })
})
