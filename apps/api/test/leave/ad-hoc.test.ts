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

async function who(o: Parameters<typeof createActor>[2]) {
  const a = await createActor(app, prisma, o)
  const sub = await createPushSubscription(prisma, a.user.id)
  return { ...a, endpoint: sub.endpoint }
}

async function setup() {
  const gv = await who({ role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
  const gvB = await who({ role: 'HOMEROOM_TEACHER', fullName: 'GV Hai' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const C = await createClass(prisma, '10A3')
  const an = await who({ classId: A.id, fullName: 'Lò Văn An' })
  const chi = await who({ classId: B.id, fullName: 'Chi B' })
  const dung = await who({ classId: C.id, fullName: 'Dung C' })
  const ad = await who({ role: 'ADMIN', fullName: 'Admin' })
  const vp = await who({ role: 'VICE_PRINCIPAL', fullName: 'Phó HT' })
  const gvt = await who({ role: 'TEACHER', fullName: 'GV Thường' })
  const bv = await who({ role: 'GUARD', fullName: 'Bảo Vệ' })
  const bv2 = await who({ role: 'GUARD', fullName: 'Bảo Vệ Hai' })
  return { gv, gvB, A, B, C, an, chi, dung, ad, vp, gvt, bv, bv2 }
}

const body = (studentId: string, extra: object = {}) => ({
  studentId,
  reason: 'Đi khám răng',
  plannedReturnAt: '2026-12-09T03:00:00Z',
  ...extra
})

describe('POST /leave-requests/ad-hoc', () => {
  it('ghi nhận, báo GVCN, Bảo vệ tạo thấy lý do còn Bảo vệ khác thì không', async () => {
    const s = await setup()
    const res = await s.bv.api.post('/leave-requests/ad-hoc', body(s.an.user.id))
    expect(res.statusCode).toBe(201)
    const b = res.json()
    expect(b).toMatchObject({
      isAdHoc: true,
      status: 'APPROVED',
      state: 'OUT',
      plannedOutAt: '2026-12-09T02:00:00.000Z',
      outAt: '2026-12-09T02:00:00.000Z',
      createdByName: 'Bảo Vệ',
      reason: 'Đi khám răng'
    })
    expect(push.sent).toHaveLength(1)
    expect(push.sent[0]!.endpoint).toBe(s.gv.endpoint)
    expect(push.sent[0]!.message).toMatchObject({
      title: 'Ra ngoài không có đơn',
      body: 'Lò Văn An · 10A1 ra ngoài không có đơn — cần GVCN xác nhận'
    })
    const mine = (await s.bv.api.get('/leave-requests/gate')).json()
    expect(mine.outside.find((x: { id: string }) => x.id === b.id).reason).toBe('Đi khám răng')
    const other = (await s.bv2.api.get('/leave-requests/gate')).json()
    expect(other.outside.find((x: { id: string }) => x.id === b.id).reason).toBeNull()
  })

  it('lớp không GVCN ⇒ báo Admin + Phó HT', async () => {
    const s = await setup()
    const res = await s.bv.api.post('/leave-requests/ad-hoc', body(s.dung.user.id))
    expect(res.statusCode).toBe(201)
    expect(push.sent.map((p) => p.endpoint).sort()).toEqual([s.ad.endpoint, s.vp.endpoint].sort())
  })

  it('lỗi giờ, đang ở ngoài, ngoài phạm vi, không tìm thấy, không quyền', async () => {
    const s = await setup()
    const same = await s.bv.api.post(
      '/leave-requests/ad-hoc',
      body(s.an.user.id, { plannedReturnAt: '2026-12-09T02:00:00Z' })
    )
    expect(same.statusCode).toBe(400)
    expect(same.json().error.code).toBe('invalid_leave_times')
    expect(same.json().error.details.reason).toBe('return_before_out')
    const long = await s.bv.api.post(
      '/leave-requests/ad-hoc',
      body(s.an.user.id, { plannedReturnAt: '2026-12-16T02:00:01Z' })
    )
    expect(long.json().error.details.reason).toBe('too_long')
    expect((await s.bv.api.post('/leave-requests/ad-hoc', body(s.an.user.id))).statusCode).toBe(201)
    const again = await s.bv.api.post('/leave-requests/ad-hoc', body(s.an.user.id))
    expect(again.statusCode).toBe(409)
    expect(again.json().error.code).toBe('student_already_out')
    const scope = await s.gv.api.post('/leave-requests/ad-hoc', body(s.chi.user.id))
    expect(scope.statusCode).toBe(403)
    expect(scope.json().error.code).toBe('student_not_in_scope')
    const gone = await createUser(prisma, { classId: s.A.id, deletedAt: new Date() })
    const nf = await s.bv.api.post('/leave-requests/ad-hoc', body(gone.id))
    expect(nf.statusCode).toBe(404)
    expect(nf.json().error.code).toBe('student_not_found')
    const gvt = await s.gvt.api.post('/leave-requests/ad-hoc', body(s.an.user.id))
    expect(gvt.statusCode).toBe(403)
    expect(gvt.json().error.code).toBe('forbidden')
  })

  it('push lỗi vẫn 201', async () => {
    const s = await setup()
    push.throwing.add(s.gv.endpoint)
    const res = await s.bv.api.post('/leave-requests/ad-hoc', body(s.an.user.id))
    expect(res.statusCode).toBe(201)
  })

  it('hoàn tác ad-hoc ⇒ xóa bản ghi', async () => {
    const s = await setup()
    const id = (await s.bv.api.post('/leave-requests/ad-hoc', body(s.an.user.id))).json().id
    const u = await s.bv.api.post(`/leave-requests/${id}/undo`, { step: 'out' })
    expect(u.statusCode).toBe(200)
    expect(u.json()).toEqual({ deleted: true })
    expect((await s.ad.api.get(`/leave-requests/${id}`)).statusCode).toBe(404)
  })
})

describe('POST /leave-requests/:id/acknowledge', () => {
  it('Đã biết, lặp lại giữ nguyên mốc; đơn thường 409; sai người 403', async () => {
    const s = await setup()
    const id = (await s.bv.api.post('/leave-requests/ad-hoc', body(s.an.user.id))).json().id
    const r1 = await s.gv.api.post(`/leave-requests/${id}/acknowledge`)
    expect(r1.statusCode).toBe(200)
    expect(r1.json()).toMatchObject({
      acknowledgedAt: '2026-12-09T02:00:00.000Z',
      canAcknowledge: false
    })
    clock.advance(60_000)
    const r2 = await s.gv.api.post(`/leave-requests/${id}/acknowledge`)
    expect(r2.statusCode).toBe(200)
    expect(r2.json().acknowledgedAt).toBe('2026-12-09T02:00:00.000Z')
    const normal = await createLeave(prisma, { studentId: s.an.user.id, status: 'APPROVED' })
    const n = await s.gv.api.post(`/leave-requests/${normal.id}/acknowledge`)
    expect(n.statusCode).toBe(409)
    expect(n.json().error.code).toBe('not_ad_hoc')
    expect((await s.gvB.api.post(`/leave-requests/${id}/acknowledge`)).statusCode).toBe(403)
    expect((await s.bv.api.post(`/leave-requests/${id}/acknowledge`)).statusCode).toBe(403)
  })
})
