import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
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
  const nn2 = await actorWithSub({
    role: 'HOMEROOM_TEACHER',
    isDisciplineTeacher: true,
    fullName: 'Nề Nếp Hai'
  })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const C = await createClass(prisma, '10A3', { homeroomTeacherId: nn2.user.id })
  const lt = await actorWithSub({ classId: A.id, fullName: 'Lò Văn An' })
  await prisma.class.update({ where: { id: A.id }, data: { monitorId: lt.user.id } })
  const an = await actorWithSub({ classId: A.id })
  const co = await actorWithSub({ classId: A.id, isRedFlag: true })
  const nn = await actorWithSub({
    role: 'TEACHER',
    isDisciplineTeacher: true,
    fullName: 'Nề Nếp Một'
  })
  const gvt = await actorWithSub({ role: 'TEACHER' })
  const ad = await actorWithSub({ role: 'ADMIN' })
  const ht = await actorWithSub({ role: 'PRINCIPAL' })
  const pht = await actorWithSub({ role: 'VICE_PRINCIPAL' })
  const p101 = await makeTarget(prisma, { classId: A.id, name: 'P101' })
  const e = await createEvaluation(prisma, {
    targetId: p101.id,
    score: 3,
    scorerId: co.user.id,
    scorerName: 'Cờ Đỏ',
    photoKeys: ['evaluations/2026/12/x.jpg'],
    createdAt: T
  })
  const a = await createAppeal(prisma, {
    evaluationId: e.id,
    submittedById: lt.user.id,
    submitterKind: 'MONITOR',
    classId: A.id,
    evidenceKey: 'appeals/2026/12/ev.jpg',
    createdAt: new Date('2026-12-08T04:00:00Z')
  })
  const eB = await createEvaluation(prisma, { classId: B.id, score: 2, createdAt: T })
  const b = await createAppeal(prisma, {
    evaluationId: eB.id,
    submittedById: gvB.user.id,
    submitterKind: 'HOMEROOM',
    classId: B.id,
    createdAt: new Date('2026-12-08T05:00:00Z')
  })
  return { gv, gvB, nn2, A, B, C, lt, an, co, nn, gvt, ad, ht, pht, p101, e, a, eB, b }
}

describe('GET /appeals', () => {
  it('chỉ GV nề nếp (xử lý) và Cờ đỏ (chỉ xem) xem được (D-78)', async () => {
    const s = await setup()
    for (const [who, can] of [
      [s.nn, true],
      [s.co, false]
    ] as const) {
      const res = await who.api.get('/appeals')
      expect(res.statusCode).toBe(200)
      const body = res.json()
      expect(body.total).toBe(2)
      expect(body.items.map((i: { id: string }) => i.id)).toEqual([s.a.id, s.b.id])
      expect(body.items.every((i: { canResolve: boolean }) => i.canResolve === can)).toBe(true)
    }
    for (const who of [s.gv, s.gvB, s.lt, s.an, s.gvt, s.ad, s.ht, s.pht]) {
      const res = await who.api.get('/appeals')
      expect(res.statusCode).toBe(403)
      expect(res.json().error.code).toBe('forbidden')
    }
  })

  it('RESOLVED sắp resolvedAt giảm dần; overdue chỉ cho OPEN quá 48 giờ', async () => {
    const s = await setup()
    await prisma.appeal.update({
      where: { id: s.a.id },
      data: { createdAt: new Date('2026-12-07T02:00:00Z') }
    })
    let items = (await s.nn.api.get('/appeals')).json().items
    expect(items.find((i: { id: string }) => i.id === s.a.id).overdue).toBe(false)
    await prisma.appeal.update({
      where: { id: s.a.id },
      data: { createdAt: new Date('2026-12-07T01:59:59.999Z') }
    })
    items = (await s.nn.api.get('/appeals')).json().items
    expect(items[0].id).toBe(s.a.id)
    expect(items[0].overdue).toBe(true)

    const e2 = await createEvaluation(prisma, { classId: s.A.id, createdAt: T })
    const old = await createAppeal(prisma, {
      evaluationId: e2.id,
      submittedById: s.gv.user.id,
      status: 'REJECTED',
      resolutionNote: 'x',
      resolvedById: s.nn.user.id,
      resolvedAt: new Date('2026-12-04T02:00:00Z'),
      createdAt: new Date('2026-12-04T01:00:00Z')
    })
    const e3 = await createEvaluation(prisma, { classId: s.A.id, createdAt: T })
    const recent = await createAppeal(prisma, {
      evaluationId: e3.id,
      submittedById: s.gv.user.id,
      status: 'REJECTED',
      resolutionNote: 'x',
      resolvedById: s.nn.user.id,
      resolvedAt: new Date('2026-12-08T02:00:00Z'),
      createdAt: new Date('2026-12-08T01:00:00Z')
    })
    const res = (await s.nn.api.get('/appeals?status=RESOLVED')).json()
    expect(res.total).toBe(2)
    expect(res.items.map((i: { id: string }) => i.id)).toEqual([recent.id, old.id])
    expect(res.items[1].overdue).toBe(false)
  })
})

describe('GET /appeals/:id', () => {
  it('trả ảnh dòng, bằng chứng, người gửi, lớp', async () => {
    const s = await setup()
    for (const who of [s.nn, s.co]) {
      const res = await who.api.get(`/appeals/${s.a.id}`)
      expect(res.statusCode).toBe(200)
      const b = res.json()
      expect(b.photoUrls).toHaveLength(1)
      expect(b.evidenceUrl).toContain('/api/v1/files/appeals/')
      expect(b.submitter).toMatchObject({
        fullName: who === s.co ? null : 'Lò Văn An',
        kind: 'MONITOR'
      })
      expect(b.className).toBe('10A1')
    }
    expect((await s.gv.api.get(`/appeals/${s.a.id}`)).statusCode).toBe(403)
    const nf = await s.nn.api.get('/appeals/00000000-0000-4000-8000-000000000000')
    expect(nf.statusCode).toBe(404)
  })
})

describe('POST /appeals/:id/accept', () => {
  it('chấp nhận: cập nhật dòng, thông báo người gửi + GVCN (D-50)', async () => {
    const s = await setup()
    const res = await s.nn.api.post(`/appeals/${s.a.id}/accept`, {
      newScore: 4.5,
      note: 'Đã kiểm tra lại'
    })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      status: 'ACCEPTED',
      newScore: 4.5,
      resolvedAt: '2026-12-09T02:00:00.000Z',
      resolvedByName: 'Nề Nếp Một',
      canResolve: false
    })
    const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: s.e.id } })
    expect(ev.score.toNumber()).toBe(4.5)
    expect(ev.deduction.toNumber()).toBe(0.5)
    expect(ev.details).toMatchObject({ adjustment: { newScore: 4.5, appealId: s.a.id } })
    expect(push.sent.map((x) => x.endpoint).sort()).toEqual([s.lt.endpoint, s.gv.endpoint].sort())
    expect(push.sent[0]!.message).toEqual({
      title: 'Đề nghị xem lại được chấp nhận',
      body: 'Vệ sinh — P101: điểm mới 4.5/5',
      url: `/ne-nep/tong-ket/chi-tiet?tuan=2026-12-07&lop=${s.A.id}`,
      tag: `appeal-${s.a.id}`
    })
  })

  it('dùng chi tiết mới nhất của dòng điểm: giữ bản sửa mức của Quản trị + adjustment', async () => {
    const s = await setup()
    const lv = '00000000-0000-4000-8000-000000000001'
    await prisma.evaluation.update({
      where: { id: s.e.id },
      data: {
        score: 4,
        deduction: 1,
        details: {
          levels: [
            { levelId: lv, code: 'V1', description: 'Vi phạm', points: 1, unit: null, quantity: 0 }
          ],
          extra: null
        }
      }
    })
    const edit = await s.ad.api.patch(`/evaluations/${s.e.id}`, {
      levels: [{ levelId: lv, quantity: 1 }]
    })
    expect(edit.statusCode).toBe(200)
    expect((await s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4.5 })).statusCode).toBe(
      200
    )
    const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: s.e.id } })
    expect(ev.details).toMatchObject({
      levels: [{ levelId: lv, quantity: 1 }],
      adjustment: { newScore: 4.5, appealId: s.a.id }
    })
    expect(ev.score.toNumber()).toBe(4.5)
  })

  it('thông báo theo Appeal.classId dù phòng đã gán lại', async () => {
    const s = await setup()
    await prisma.scoringTarget.update({ where: { id: s.p101.id }, data: { classId: s.B.id } })
    expect((await s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4 })).statusCode).toBe(200)
    const eps = push.sent.map((x) => x.endpoint)
    expect(eps.sort()).toEqual([s.lt.endpoint, s.gv.endpoint].sort())
    expect(eps).not.toContain(s.gvB.endpoint)
  })

  it('Hiệu trưởng / Phó HT / ADMIN / Cờ đỏ / GVCN bị chặn; GV nề nếp khác từ chối được', async () => {
    const s = await setup()
    expect((await s.ht.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4 })).statusCode).toBe(403)
    expect((await s.pht.api.post(`/appeals/${s.b.id}/reject`, { note: 'x' })).statusCode).toBe(403)
    const gv = await s.gv.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4 })
    expect(gv.statusCode).toBe(403)
    expect((await s.ad.api.post(`/appeals/${s.b.id}/reject`, { note: 'x' })).statusCode).toBe(403)
    expect((await s.co.api.post(`/appeals/${s.b.id}/reject`, { note: 'x' })).statusCode).toBe(403)
    expect((await s.nn2.api.post(`/appeals/${s.b.id}/reject`, { note: 'x' })).statusCode).toBe(200)
  })

  it('own_appeal: GV nề nếp không tự xử lý đề nghị mình gửi', async () => {
    const s = await setup()
    const e = await createEvaluation(prisma, {
      classId: s.C.id,
      score: 2,
      createdAt: T
    })
    const own = await createAppeal(prisma, {
      evaluationId: e.id,
      submittedById: s.nn2.user.id,
      submitterKind: 'HOMEROOM',
      classId: s.C.id
    })
    const list = (await s.nn2.api.get('/appeals')).json().items
    expect(list.find((i: { id: string }) => i.id === own.id).canResolve).toBe(false)
    const r = await s.nn2.api.post(`/appeals/${own.id}/accept`, { newScore: 3 })
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('own_appeal')
    push.sent = []
    expect((await s.nn.api.post(`/appeals/${own.id}/accept`, { newScore: 3 })).statusCode).toBe(200)
    expect(push.sent.map((x) => x.endpoint)).toEqual([s.nn2.endpoint])
  })

  it('điểm không hợp lệ, lần hai, bằng điểm hiện tại', async () => {
    const s = await setup()
    for (const v of [4.3, 5.5]) {
      const r = await s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: v })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('invalid_score')
    }
    expect((await s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: 3 })).statusCode).toBe(200)
    const again = await s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4 })
    expect(again.statusCode).toBe(409)
    expect(again.json().error.code).toBe('already_resolved')
  })

  it('song song: đúng một request thắng', async () => {
    const s = await setup()
    const [r1, r2] = await Promise.all([
      s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4 }),
      s.nn2.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4.5 })
    ])
    const codes = [r1.statusCode, r2.statusCode].sort()
    expect(codes).toEqual([200, 409])
    const winner = r1.statusCode === 200 ? 4 : 4.5
    const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: s.e.id } })
    expect(ev.score.toNumber()).toBe(winner)
    expect(push.sent.filter((x) => x.endpoint === s.lt.endpoint)).toHaveLength(1)
  })

  it('đề nghị quá hạn vẫn xử lý được; push lỗi không làm hỏng', async () => {
    const s = await setup()
    await prisma.appeal.update({
      where: { id: s.a.id },
      data: { createdAt: new Date('2026-12-07T01:00:00Z') }
    })
    push.throwing.add(s.lt.endpoint)
    expect((await s.nn.api.post(`/appeals/${s.a.id}/accept`, { newScore: 4 })).statusCode).toBe(200)
  })
})

describe('POST /appeals/:id/reject', () => {
  it('thiếu note ⇒ 400; từ chối giữ điểm', async () => {
    const s = await setup()
    const bad = await s.nn.api.post(`/appeals/${s.a.id}/reject`, {})
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('validation_failed')
    const res = await s.nn.api.post(`/appeals/${s.a.id}/reject`, { note: 'Ảnh cho thấy rác' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ status: 'REJECTED', newScore: null })
    const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: s.e.id } })
    expect(ev.score.toNumber()).toBe(3)
    expect(push.sent[0]!.message).toMatchObject({
      title: 'Đề nghị xem lại bị từ chối',
      body: 'Vệ sinh — P101: giữ nguyên điểm'
    })
  })
})

describe('D-53: người xem là HS không thấy tên', () => {
  it('Cờ đỏ: list/detail/export ẩn tên người chấm, người gửi, người xử lý', async () => {
    const s = await setup()
    await prisma.appeal.update({
      where: { id: s.a.id },
      data: {
        status: 'ACCEPTED',
        newScore: 3,
        resolvedById: s.nn.user.id,
        resolvedAt: new Date('2026-12-08T06:00:00Z')
      }
    })
    const list = (await s.co.api.get('/appeals?status=ALL')).json()
    const item = list.items.find((i: { id: string }) => i.id === s.a.id)
    expect(item.submitter.id).toBeNull()
    expect(item.submitter.fullName).toBeNull()
    expect(item.resolvedByName).toBeNull()
    expect(item.evaluation.scorerName).toBeNull()
    const d = (await s.co.api.get(`/appeals/${s.a.id}`)).json()
    expect(d.submitter.fullName).toBeNull()
    expect(d.resolvedByName).toBeNull()
    expect(d.evaluation.scorerName).toBeNull()
    const ex = await s.co.api.get('/appeals/export')
    expect(ex.statusCode).toBe(200)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(ex.rawPayload as unknown as ArrayBuffer)
    const text: string[] = []
    wb.worksheets[0]!.eachRow((r) => r.eachCell((c) => text.push(String(c.value ?? ''))))
    expect(text.join('|')).not.toMatch(/Lò Văn An|Nề Nếp Một/)
    // GV nề nếp vẫn thấy tên
    const d2 = (await s.nn.api.get(`/appeals/${s.a.id}`)).json()
    expect(d2.submitter.fullName).toBe('Lò Văn An')
    expect(d2.evaluation.scorerName).toBe('Cờ Đỏ')
    expect(d2.resolvedByName).toBe('Nề Nếp Một')
  })
})
