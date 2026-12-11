import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createClass,
  createEvaluation,
  createPushSubscription,
  makeTarget
} from '../helpers/factories'
import { jpegBase64 } from '../helpers/images'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage'
import type { FakePush } from '../../src/lib/push/fake'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let storage: InMemoryStorage
let push: FakePush

beforeAll(async () => {
  ;({ app, prisma, clock, storage, push } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  await storage.deleteMany(storage.keys())
  push.sent = []
  push.throwing.clear()
})

const T = new Date('2026-12-08T03:00:00Z')

async function actorWithSub(overrides: Parameters<typeof createActor>[2]) {
  const a = await createActor(app, prisma, overrides)
  const sub = await createPushSubscription(prisma, a.user.id)
  return { ...a, endpoint: sub.endpoint }
}

async function setup() {
  const gv = await actorWithSub({ role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
  const gvB = await actorWithSub({ role: 'HOMEROOM_TEACHER' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const lt = await actorWithSub({ classId: A.id, fullName: 'Lò Văn An' })
  const ltB = await actorWithSub({ classId: B.id })
  await prisma.class.update({ where: { id: A.id }, data: { monitorId: lt.user.id } })
  await prisma.class.update({ where: { id: B.id }, data: { monitorId: ltB.user.id } })
  const an = await actorWithSub({ classId: A.id })
  const co = await actorWithSub({ classId: A.id, isRedFlag: true, fullName: 'Cờ Đỏ' })
  const nn1 = await actorWithSub({ role: 'TEACHER', isDisciplineTeacher: true })
  const nn2 = await actorWithSub({ role: 'TEACHER', isDisciplineTeacher: true })
  const gvt = await actorWithSub({ role: 'TEACHER' })
  const ad = await actorWithSub({ role: 'ADMIN' })
  const ht = await actorWithSub({ role: 'PRINCIPAL' })
  const p101 = await makeTarget(prisma, { classId: A.id, name: 'P101' })
  const p201 = await makeTarget(prisma, { classId: B.id, name: 'P201' })
  const mk = (x: Parameters<typeof createEvaluation>[1] = {}) =>
    createEvaluation(prisma, {
      targetId: p101.id,
      score: 3,
      scorerId: co.user.id,
      scorerName: 'Cờ Đỏ',
      createdAt: T,
      ...x
    })
  const e = await mk()
  return { gv, gvB, A, B, lt, ltB, an, co, nn1, nn2, gvt, ad, ht, p101, p201, e, mk }
}

const post = <R>(a: { api: { post: (url: string, body: unknown) => R } }, body: unknown) =>
  a.api.post('/appeals', body)

describe('POST /appeals', () => {
  it('originalScore lấy từ dòng điểm hiện tại (đọc lại sau khi khóa)', async () => {
    const s = await setup()
    const e = await s.mk({ score: 2 })
    const res = await post(s.lt, { evaluationId: e.id, reason: 'Phòng đã dọn' })
    expect(res.statusCode).toBe(201)
    expect(res.json().originalScore).toBe(2)
    const ghost = await post(s.lt, {
      evaluationId: '00000000-0000-4000-8000-000000000000',
      reason: 'Không có'
    })
    expect(ghost.statusCode).toBe(404)
  })


  it('Lớp trưởng gửi: 201, DTO ẩn tên với HS, thông báo đúng người (D-50)', async () => {
    const s = await setup()
    const res = await post(s.lt, {
      evaluationId: s.e.id,
      reason: '  Phòng đã dọn trước giờ chấm  '
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body).toMatchObject({
      status: 'OPEN',
      submitterKind: 'MONITOR',
      submitterName: null,
      reason: 'Phòng đã dọn trước giờ chấm',
      originalScore: 3,
      newScore: null,
      hasEvidence: false,
      canWithdraw: true,
      createdAt: '2026-12-09T02:00:00.000Z'
    })
    const db = await prisma.appeal.findUniqueOrThrow({ where: { id: body.id } })
    expect(db).toMatchObject({
      classId: s.A.id,
      submittedById: s.lt.user.id,
      submittedByName: 'Lò Văn An'
    })
    expect(push.sent.map((x) => x.endpoint).sort()).toEqual(
      [s.nn1.endpoint, s.nn2.endpoint, s.co.endpoint].sort()
    )
    const forNn = push.sent.find((x) => x.endpoint === s.nn1.endpoint)!
    expect(forNn.message).toEqual({
      title: 'Đề nghị xem lại mới',
      body: 'Lớp trưởng · 10A1: Vệ sinh — P101',
      url: `/ne-nep/xem-lai?id=${body.id}`,
      tag: `appeal-${body.id}`
    })
    const forCo = push.sent.find((x) => x.endpoint === s.co.endpoint)!
    expect(forCo.message).toEqual({
      title: 'Dòng bạn chấm có đề nghị xem lại',
      body: 'Vệ sinh — P101 · 10A1',
      url: '/ne-nep/cham-diem/lich-su',
      tag: `appeal-${body.id}`
    })
  })

  it('GVCN gửi: submitterKind HOMEROOM, tên thật, nhãn GVCN', async () => {
    const s = await setup()
    const res = await post(s.gv, { evaluationId: s.e.id, reason: 'x' })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ submitterKind: 'HOMEROOM', submitterName: 'GV Một' })
    const m = push.sent.find((x) => x.endpoint === s.nn1.endpoint)!.message
    expect(m.body).toBe('GVCN · 10A1: Vệ sinh — P101')
  })

  it('người chấm cũng là GV nề nếp nhận đúng một thông báo; scorerId null chỉ GV nề nếp', async () => {
    const s = await setup()
    const e1 = await s.mk({ scorerId: s.nn1.user.id })
    await post(s.lt, { evaluationId: e1.id, reason: 'x' })
    expect(push.sent.filter((x) => x.endpoint === s.nn1.endpoint)).toHaveLength(1)
    expect(push.sent.some((x) => x.endpoint === s.co.endpoint)).toBe(false)
    push.sent = []
    const e2 = await s.mk({ scorerId: null })
    await post(s.lt, { evaluationId: e2.id, reason: 'x' })
    expect(push.sent.map((x) => x.endpoint).sort()).toEqual([s.nn1.endpoint, s.nn2.endpoint].sort())
  })

  it('không còn GV nề nếp ⇒ chỉ người chấm; GV nề nếp bị khóa không nhận; push lỗi vẫn 201', async () => {
    const s = await setup()
    await prisma.user.updateMany({
      where: { id: { in: [s.nn1.user.id, s.nn2.user.id] } },
      data: { isDisciplineTeacher: false, role: 'TEACHER' }
    })
    await post(s.lt, { evaluationId: s.e.id, reason: 'x' })
    expect(push.sent.map((x) => x.endpoint)).toEqual([s.co.endpoint])

    push.sent = []
    await prisma.user.update({
      where: { id: s.nn1.user.id },
      data: { isDisciplineTeacher: true }
    })
    await prisma.user.update({ where: { id: s.nn2.user.id }, data: { isDisciplineTeacher: true } })
    await prisma.user.update({ where: { id: s.nn1.user.id }, data: { lockedAt: new Date() } })
    const e2 = await s.mk()
    push.throwing.add(s.nn2.endpoint)
    const res = await post(s.lt, { evaluationId: e2.id, reason: 'x' })
    expect(res.statusCode).toBe(201)
    expect(push.sent.map((x) => x.endpoint)).toEqual([s.co.endpoint])
  })

  it('phạm vi: chỉ GVCN/Lớp trưởng của lớp sở hữu dòng', async () => {
    const s = await setup()
    for (const who of [s.an, s.co, s.gvB, s.ltB, s.gvt, s.nn1, s.ad, s.ht]) {
      const res = await post(who, { evaluationId: s.e.id, reason: 'x' })
      expect(res.statusCode, who.user.fullName).toBe(403)
      expect(res.json().error.code).toBe('forbidden')
    }
    const other = await s.mk({ targetId: s.p201.id })
    expect((await post(s.lt, { evaluationId: other.id, reason: 'x' })).statusCode).toBe(403)
  })

  it('trùng: 409 appeal_exists kèm details; đua nhau đúng một 201 và một ảnh', async () => {
    const s = await setup()
    const first = await post(s.lt, { evaluationId: s.e.id, reason: 'x' })
    const id = first.json().id
    const res = await post(s.gv, { evaluationId: s.e.id, reason: 'y' })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toMatchObject({
      code: 'appeal_exists',
      message: 'Dòng này đã có đề nghị, do Lớp trưởng gửi lúc 09:00',
      details: { appealId: id, submitterKind: 'MONITOR', createdAt: '2026-12-09T02:00:00.000Z' }
    })
    expect((await post(s.lt, { evaluationId: s.e.id, reason: 'x' })).statusCode).toBe(409)

    const e2 = await s.mk()
    const results = await Promise.all([
      post(s.gv, { evaluationId: e2.id, reason: 'a', evidence: jpegBase64() }),
      post(s.lt, { evaluationId: e2.id, reason: 'b', evidence: jpegBase64() })
    ])
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
    expect(storage.keys().filter((k) => k.startsWith('appeals/'))).toHaveLength(1)
  })

  it('ảnh bằng chứng: lưu khóa appeals/…; PNG ⇒ invalid_image', async () => {
    const s = await setup()
    const res = await post(s.lt, { evaluationId: s.e.id, reason: 'x', evidence: jpegBase64() })
    expect(res.statusCode).toBe(201)
    expect(res.json().hasEvidence).toBe(true)
    const keys = storage.keys().filter((k) => k.startsWith('appeals/'))
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/^appeals\/2026\/12\/[0-9a-f-]{36}\.jpg$/)

    const e2 = await s.mk()
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64')
    const bad = await post(s.lt, { evaluationId: e2.id, reason: 'x', evidence: png })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('invalid_image')
    expect(storage.keys().filter((k) => k.startsWith('appeals/'))).toHaveLength(1)
  })

  it('không gửi được: Nhắc nhở, điểm tối đa, Bỏ qua, đã xem lại; 404; lý do trống', async () => {
    const s = await setup()
    const rem = await s.mk({ source: 'REMINDER', score: 0 })
    expect((await post(s.lt, { evaluationId: rem.id, reason: 'x' })).json().error.code).toBe(
      'not_appealable'
    )
    const full = await s.mk({ score: 5 })
    const r = await post(s.lt, { evaluationId: full.id, reason: 'x' })
    expect(r.statusCode).toBe(400)
    expect(r.json().error).toMatchObject({
      code: 'not_appealable',
      message: 'Dòng này đạt điểm tối đa'
    })
    const skip = await s.mk({ source: 'SKIP', score: 5 })
    expect((await post(s.lt, { evaluationId: skip.id, reason: 'x' })).statusCode).toBe(400)
    const done = await s.mk()
    await createAppeal(prisma, {
      evaluationId: done.id,
      status: 'REJECTED',
      classId: s.A.id,
      resolvedById: s.ad.user.id,
      resolvedAt: new Date('2026-12-08T10:00:00Z'),
      resolutionNote: 'không đúng'
    })
    const r2 = await post(s.lt, { evaluationId: done.id, reason: 'x' })
    expect(r2.statusCode).toBe(400)
    expect(r2.json().error).toMatchObject({
      code: 'not_appealable',
      message: 'Dòng này đã được xem lại'
    })
    expect(
      (await post(s.lt, { evaluationId: '3f2b1c3e-0000-4000-8000-000000000000', reason: 'x' }))
        .statusCode
    ).toBe(404)
    const blank = await post(s.lt, { evaluationId: s.e.id, reason: '   ' })
    expect(blank.statusCode).toBe(400)
    expect(blank.json().error.code).toBe('validation_failed')
  })

  it('tuần chấm (D-51): CN 23:59:59 còn hạn đến T2 00:00; T2 00:00 thuộc tuần mới', async () => {
    const s = await setup()
    const sRow = await s.mk({ createdAt: new Date('2026-12-06T16:59:59Z') })
    const s2 = await s.mk({ createdAt: new Date('2026-12-06T16:59:59Z') })
    clock.set('2026-12-06T16:59:59.999Z')
    expect((await post(s.lt, { evaluationId: sRow.id, reason: 'x' })).statusCode).toBe(201)
    clock.set('2026-12-06T17:00:00Z')
    const closed = await post(s.lt, { evaluationId: s2.id, reason: 'x' })
    expect(closed.statusCode).toBe(409)
    expect(closed.json().error.code).toBe('appeal_window_closed')
    clock.set('2026-12-09T02:00:00Z')
    const m = await s.mk({ createdAt: new Date('2026-12-06T17:00:00Z') })
    expect((await post(s.lt, { evaluationId: m.id, reason: 'x' })).statusCode).toBe(201)
  })
})

describe('DELETE /appeals/:id', () => {
  it('người gửi / GVCN rút; xóa ảnh; gửi lại được; người khác 403', async () => {
    const s = await setup()
    const c = await post(s.lt, { evaluationId: s.e.id, reason: 'x', evidence: jpegBase64() })
    const id = c.json().id
    expect(storage.keys().some((k) => k.startsWith('appeals/'))).toBe(true)
    expect((await s.lt.api.delete(`/appeals/${id}`)).statusCode).toBe(204)
    expect(await prisma.appeal.count()).toBe(0)
    expect(storage.keys().some((k) => k.startsWith('appeals/'))).toBe(false)

    const again = await post(s.lt, { evaluationId: s.e.id, reason: 'x' })
    expect(again.statusCode).toBe(201)
    expect((await s.gv.api.delete(`/appeals/${again.json().id}`)).statusCode).toBe(204)

    const byGv = await post(s.gv, { evaluationId: s.e.id, reason: 'x' })
    const gid = byGv.json().id
    for (const who of [s.lt, s.gvB, s.an]) {
      expect((await who.api.delete(`/appeals/${gid}`)).statusCode).toBe(403)
    }
  })

  it('đã xử lý ⇒ 409 already_resolved; id lạ ⇒ 404', async () => {
    const s = await setup()
    const a = await createAppeal(prisma, {
      evaluationId: s.e.id,
      status: 'ACCEPTED',
      newScore: 4,
      submittedById: s.lt.user.id,
      classId: s.A.id,
      resolvedById: s.ad.user.id,
      resolvedAt: new Date('2026-12-08T10:00:00Z'),
      resolutionNote: 'ok'
    })
    const r = await s.lt.api.delete(`/appeals/${a.id}`)
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('already_resolved')
    expect(
      (await s.lt.api.delete('/appeals/3f2b1c3e-0000-4000-8000-000000000000')).statusCode
    ).toBe(404)
  })
})

describe('dọn ảnh bằng chứng khi dòng bị xóa', () => {
  const evidence = () => storage.keys().filter((k) => k.startsWith('appeals/'))

  it('Admin xóa dòng điểm', async () => {
    const s = await setup()
    await post(s.lt, { evaluationId: s.e.id, reason: 'x', evidence: jpegBase64() })
    expect(evidence()).toHaveLength(1)
    expect((await s.ad.api.delete(`/evaluations/${s.e.id}`)).statusCode).toBe(204)
    expect(await prisma.appeal.count()).toBe(0)
    expect(evidence()).toHaveLength(0)
  })

  it('người chấm hoàn tác bị bỏ qua khi dòng đã có đề nghị (giữ đề nghị và ảnh)', async () => {
    const s = await setup()
    const e = await s.mk({ createdAt: new Date('2026-12-09T01:59:00Z') })
    await post(s.lt, { evaluationId: e.id, reason: 'x', evidence: jpegBase64() })
    expect(evidence()).toHaveLength(1)
    const r = await s.co.api.post('/scoring/undo', { evaluationIds: [e.id] })
    expect(r.json()).toEqual({ deleted: [], skipped: [e.id] })
    expect(evidence()).toHaveLength(1)
  })

  it('Admin xóa dòng điểm', async () => {
    const s = await setup()
    await post(s.lt, { evaluationId: s.e.id, reason: 'x', evidence: jpegBase64() })
    expect(evidence()).toHaveLength(1)
    expect((await s.ad.api.delete(`/evaluations/${s.e.id}`)).statusCode).toBe(204)
    expect(evidence()).toHaveLength(0)
  })
})
