import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { createTestApp, type TestClock } from '../helpers/app'
import { anonApi, createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAppeal, createBatch, createEvaluation, makeTarget } from '../helpers/factories'
import { jpegBase64 } from '../helpers/images'
import { NO_VIOLATION_NOTE } from '@sotd/shared'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage
let clock: TestClock

beforeAll(async () => {
  ;({ app, prisma, storage, clock } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  storage.afterPut = undefined
  storage.failPutAt = undefined
  await storage.deleteMany(storage.keys())
})

const LV = randomUUID()
/** Đặt điểm tiêu chí (tối đa 5) bằng dòng phát sinh (mỗi mức chỉ chọn 1 lần nên không dùng số lượng). */
const set = (score: number) => ({
  levels: [{ levelId: LV, quantity: 0 }],
  extras: [{ points: 5 - score, reason: 'Đặt điểm' }]
})
const details = {
  levels: [{ levelId: LV, code: 'V1', description: 'Vi phạm', points: 1, unit: null, quantity: 0 }],
  extras: []
}

const enc = new TextEncoder()
async function putKey(k: string): Promise<string> {
  await storage.put(k, enc.encode('x'), 'image/jpeg')
  return k
}

async function mine(createdAt = new Date('2026-12-09T01:00:00Z'), extra = {}) {
  const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
  const ev = await createEvaluation(prisma, {
    scorerId: me.user.id,
    scorerName: me.user.fullName,
    maxScore: 5,
    details,
    createdAt,
    photoKeys: ['evaluations/2026/12/base.jpg'],
    ...extra
  })
  return { me, ev }
}

describe('GET /evaluations/:id', () => {
  it('returns signed photo urls that serve the file', async () => {
    const k = await putKey('evaluations/2026/12/a.jpg')
    const { me, ev } = await mine(undefined, { photoKeys: [k] })
    const res = await me.api.get(`/evaluations/${ev.id}`)
    expect(res.statusCode).toBe(200)
    const url: string = res.json().photoUrls[0]
    expect(url.startsWith('/api/v1/files/evaluations/')).toBe(true)
    expect(url).toContain('exp=')
    expect(url).toContain('sig=')
    const file = await anonApi(app).get(url.replace('/api/v1', ''))
    expect(file.statusCode).toBe(200)
    expect(file.headers['content-type']).toContain('image/jpeg')
    const missing = await me.api.get(`/evaluations/${randomUUID()}`)
    expect(missing.statusCode).toBe(404)
  })
})

describe('PATCH /evaluations/:id', () => {
  it('tính lại điểm từ bản chụp mức; note; phát sinh', async () => {
    const { me, ev } = await mine()
    const ok = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }]
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ score: 4, deduction: 1 })
    expect(ok.json().details.levels[0].quantity).toBe(1)
    const extra = await me.api.patch(`/evaluations/${ev.id}`, {
      extras: [
        { points: 0.5, reason: 'Hỏng khóa' },
        { points: 0.25, reason: 'Nứt cửa' }
      ]
    })
    expect(extra.json()).toMatchObject({ score: 3.25, deduction: 1.75 })
    expect(extra.json().details.extras).toHaveLength(2)
    const over = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }],
      extras: [{ points: 10, reason: 'Hư hỏng nặng' }]
    })
    expect(over.json()).toMatchObject({ score: 0, deduction: 5 })
    const clearedExtra = await me.api.patch(`/evaluations/${ev.id}`, { extras: [] })
    expect(clearedExtra.json().details.extras).toEqual([])
    // client PWA cũ vẫn gửi dạng extra
    const legacy = await me.api.patch(`/evaluations/${ev.id}`, {
      extra: { points: 1, reason: 'Dạng cũ' }
    })
    expect(legacy.json().details.extras).toEqual([{ points: 1, reason: 'Dạng cũ' }])
    // bundle cũ với ≥ 2 phát sinh: chỉ thay phần tử đầu, giữ phần còn lại
    const two = [
      { points: 0.5, reason: 'A' },
      { points: 0.25, reason: 'B' }
    ]
    await me.api.patch(`/evaluations/${ev.id}`, { extras: two })
    const keep = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }],
      extra: two[0]
    })
    expect(keep.json().details.extras).toEqual(two)
    expect(keep.json()).toMatchObject({ deduction: 1.75, score: 3.25 })
    const swap = await me.api.patch(`/evaluations/${ev.id}`, {
      extra: { points: 1, reason: 'Khác' }
    })
    expect(swap.json().details.extras).toEqual([{ points: 1, reason: 'Khác' }, two[1]])
    expect(swap.json()).toMatchObject({ deduction: 2.25 })
    await me.api.patch(`/evaluations/${ev.id}`, { extras: [{ points: 1, reason: 'Dạng cũ' }] })
    // client cũ gửi extra:null kèm ghi chú: giữ nguyên phát sinh, điểm không đổi
    const before = (await me.api.get(`/evaluations/${ev.id}`)).json()
    const stale = await me.api.patch(`/evaluations/${ev.id}`, { note: 'ghi chú', extra: null })
    expect(stale.statusCode).toBe(200)
    expect(stale.json().details.extras).toEqual(before.details.extras)
    expect(stale.json().details.extra).toEqual(before.details.extras[0])
    expect(stale.json().score).toBe(before.score)
    const cleared = await me.api.patch(`/evaluations/${ev.id}`, { note: '' })
    expect(cleared.json().note).toBeNull()
    expect((await me.api.patch(`/evaluations/${ev.id}`, {})).statusCode).toBe(400)
  })

  it('levelId lạ / số lượng sai ⇒ 400 validation_failed', async () => {
    const { me, ev } = await mine()
    const unknown = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: randomUUID(), quantity: 1 }]
    })
    expect(unknown.statusCode).toBe(400)
    expect(unknown.json().error.code).toBe('validation_failed')
    for (const quantity of [-1, 1.5, 2, 100]) {
      const r = await me.api.patch(`/evaluations/${ev.id}`, { levels: [{ levelId: LV, quantity }] })
      expect(r.statusCode).toBe(400)
    }
    expect((await me.api.patch(`/evaluations/${ev.id}`, { score: 2 })).statusCode).toBe(400)
  })

  it('đổi cấu hình mức sau khi chấm không ảnh hưởng việc sửa (dùng bản chụp)', async () => {
    const { me, ev } = await mine()
    const res = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }]
    })
    expect(res.json()).toMatchObject({ score: 4, deduction: 1 })
  })

  it('dòng Nhắc nhở không có mức trừ', async () => {
    const { me, ev } = await mine(undefined, { source: 'REMINDER', maxScore: 0, score: 0 })
    const res = await me.api.patch(`/evaluations/${ev.id}`, set(0))
    expect(res.statusCode).toBe(400)
  })

  it('forbids another teacher, lets a principal edit without changing scorerName', async () => {
    const { ev } = await mine()
    const other = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const denied = await other.api.patch(`/evaluations/${ev.id}`, set(1))
    expect(denied.statusCode).toBe(403)
    expect(denied.json().error.code).toBe('forbidden')
    const hieuTruong = await createActor(app, prisma, { role: 'PRINCIPAL' })
    expect((await hieuTruong.api.patch(`/evaluations/${ev.id}`, set(1))).statusCode).toBe(403)
    const principal = await createActor(app, prisma, { role: 'ADMIN' })
    const ok = await principal.api.patch(`/evaluations/${ev.id}`, set(1))
    expect(ok.statusCode).toBe(200)
    expect(ok.json().scorerName).toBe(ev.scorerName)
  })

  it('enforces the 24h window for the scorer (23:59:59 ok, exactly 24h expired), admin always', async () => {
    const inside = await mine(new Date('2026-12-08T02:00:01Z'))
    const r1 = await inside.me.api.patch(`/evaluations/${inside.ev.id}`, set(1))
    expect(r1.statusCode).toBe(200)
    expect(r1.json().canEdit).toBe(true)

    const edge = await mine(new Date('2026-12-08T02:00:00Z'))
    const r2 = await edge.me.api.patch(`/evaluations/${edge.ev.id}`, set(1))
    expect(r2.statusCode).toBe(403)
    expect(r2.json().error.code).toBe('edit_window_expired')
    const detail = await edge.me.api.get(`/evaluations/${edge.ev.id}`)
    expect(detail.json().canEdit).toBe(false)

    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const r3 = await admin.api.patch(`/evaluations/${edge.ev.id}`, set(1))
    expect(r3.statusCode).toBe(200)
  })

  it('locks the scorer out of a row with an OPEN appeal; admin still allowed', async () => {
    const { me, ev } = await mine()
    await createAppeal(prisma, { evaluationId: ev.id })
    const open = await me.api.patch(`/evaluations/${ev.id}`, set(4))
    expect(open.statusCode).toBe(403)
    expect(open.json().error.code).toBe('appeal_locked')
    // Nút Sửa trên giao diện khớp với khóa phía máy chủ.
    const hist = await me.api.get('/scoring/history?from=2026-12-07&to=2026-12-09&page=1')
    expect(hist.json().items[0]).toMatchObject({ adjustedByAppeal: false, canEdit: false })
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    expect((await admin.api.patch(`/evaluations/${ev.id}`, set(4))).statusCode).toBe(200)
  })

  it('locks the scorer out of a row with an ACCEPTED appeal (D-52); admin unaffected', async () => {
    const { me, ev } = await mine()
    const edited = await me.api.patch(`/evaluations/${ev.id}`, set(4))
    expect(edited.statusCode).toBe(200)
    await createAppeal(prisma, {
      evaluationId: ev.id,
      status: 'ACCEPTED',
      newScore: 4,
      resolvedAt: new Date()
    })
    const locked = await me.api.patch(`/evaluations/${ev.id}`, set(2))
    expect(locked.statusCode).toBe(403)
    expect(locked.json().error.code).toBe('appeal_locked')
    expect(
      (await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })).score.toNumber()
    ).toBe(4)

    const principal = await createActor(app, prisma, { role: 'ADMIN' })
    expect((await principal.api.patch(`/evaluations/${ev.id}`, set(2))).statusCode).toBe(200)

    const hist = await me.api.get('/scoring/history?from=2026-12-07&to=2026-12-09&page=1')
    expect(hist.statusCode).toBe(200)
    expect(hist.json().items[0]).toMatchObject({ adjustedByAppeal: true, canEdit: false })
  })

  it('blocks the scorer once the appeal window closed (even within 24h), or after a REJECTED appeal', async () => {
    const late = await mine(new Date('2026-12-06T16:00:00Z')) // CN 23:00 giờ VN
    clock.set('2026-12-06T17:30:00Z') // T2 00:30 giờ VN, chưa đủ 24h
    const r = await late.me.api.patch(`/evaluations/${late.ev.id}`, set(1))
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('appeal_window_closed')
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    expect((await admin.api.patch(`/evaluations/${late.ev.id}`, set(1))).statusCode).toBe(200)

    clock.set('2026-12-09T02:00:00Z')
    const { me, ev } = await mine()
    await createAppeal(prisma, {
      evaluationId: ev.id,
      status: 'REJECTED',
      resolutionNote: 'Giữ nguyên',
      resolvedAt: new Date()
    })
    const rej = await me.api.patch(`/evaluations/${ev.id}`, set(1))
    expect(rej.statusCode).toBe(403)
    expect(rej.json().error.code).toBe('appeal_locked')
  })

  it('D-95: edit leaving a deduction without photos is rejected; SKIP note cleared', async () => {
    const { me, ev } = await mine(undefined, { photoKeys: [], note: NO_VIOLATION_NOTE })
    const r = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }]
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('photos_required')
    const ok = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }],
      image: jpegBase64()
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().note).toBeNull()
    const back = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 0 }]
    })
    expect(back.statusCode).toBe(200)
  })

  it('admin edit keeps appeal adjustment unless levels/extra actually change', async () => {
    const adj = { ...details, adjustment: { newScore: 4.5, appealId: randomUUID() } }
    const { ev } = await mine(undefined, { details: adj, score: 4.5, deduction: 0.5 })
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const note = await admin.api.patch(`/evaluations/${ev.id}`, { note: 'ghi chú' })
    expect(note.json()).toMatchObject({ score: 4.5 })
    expect(note.json().details.adjustment.newScore).toBe(4.5)
    const same = await admin.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 0 }]
    })
    expect(same.json()).toMatchObject({ score: 4.5 })
    const changed = await admin.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }]
    })
    expect(changed.json()).toMatchObject({ score: 4, deduction: 1 })
    expect(changed.json().details.adjustment).toBeUndefined()
  })

  it('replaces the photo and keeps the old one while another row still uses it', async () => {
    const kOld = await putKey('evaluations/2026/12/old.jpg')
    const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const room = await makeTarget(prisma)
    const batch = await createBatch(prisma, { scorerId: me.user.id })
    const mk = () =>
      createEvaluation(prisma, {
        targetId: room.id,
        batchId: batch.id,
        scorerId: me.user.id,
        photoKeys: [kOld],
        createdAt: new Date('2026-12-09T01:00:00Z')
      })
    const e1 = await mk()
    const e2 = await mk()

    const r1 = await me.api.patch(`/evaluations/${e1.id}`, { image: jpegBase64() })
    expect(r1.statusCode).toBe(200)
    const row1 = await prisma.evaluation.findUniqueOrThrow({ where: { id: e1.id } })
    expect(row1.photoKeys).toHaveLength(1)
    expect(row1.photoKeys[0]).not.toBe(kOld)
    expect(storage.keys()).toContain(kOld)

    const r2 = await me.api.patch(`/evaluations/${e2.id}`, { image: jpegBase64() })
    expect(r2.statusCode).toBe(200)
    expect(storage.keys()).not.toContain(kOld)
    expect(storage.keys()).toHaveLength(2)
  })

  it('cleans up the new photo when the row vanished mid-request', async () => {
    const kOld = await putKey('evaluations/2026/12/old.jpg')
    const { me, ev } = await mine(undefined, { photoKeys: [kOld] })
    storage.afterPut = async () => {
      await prisma.evaluation.delete({ where: { id: ev.id } })
    }
    const res = await me.api.patch(`/evaluations/${ev.id}`, { image: jpegBase64() })
    expect(res.statusCode).toBe(404)
    expect(storage.keys()).toEqual([kOld])
  })
})

describe('DELETE /evaluations/:id', () => {
  it('is editAnyScore only (ADMIN / discipline teacher) and removes unreferenced photos', async () => {
    const k = await putKey('evaluations/2026/12/z.jpg')
    const { me, ev } = await mine(undefined, { photoKeys: [k] })
    expect((await me.api.delete(`/evaluations/${ev.id}`)).statusCode).toBe(403)
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const res = await admin.api.delete(`/evaluations/${ev.id}`)
    expect(res.statusCode).toBe(204)
    expect(await prisma.evaluation.count({ where: { id: ev.id } })).toBe(0)
    expect(storage.keys()).toEqual([])
    expect((await admin.api.delete(`/evaluations/${ev.id}`)).statusCode).toBe(404)
  })
})
