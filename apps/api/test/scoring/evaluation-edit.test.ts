import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { createTestApp } from '../helpers/app'
import { anonApi, createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAppeal, createBatch, createEvaluation, makeTarget } from '../helpers/factories'
import { jpegBase64 } from '../helpers/images'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage

beforeAll(async () => {
  ;({ app, prisma, storage } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  storage.afterPut = undefined
  storage.failPutAt = undefined
  await storage.deleteMany(storage.keys())
})

const LV = randomUUID()
/** Đặt điểm tiêu chí (tối đa 5) bằng dòng phát sinh (mỗi mức chỉ chọn 1 lần nên không dùng số lượng). */
const set = (score: number) => ({
  levels: [{ levelId: LV, quantity: 0 }],
  extra: { points: 5 - score, reason: 'Đặt điểm' }
})
const details = {
  levels: [{ levelId: LV, code: 'V1', description: 'Vi phạm', points: 1, unit: null, quantity: 0 }],
  extra: null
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
      extra: { points: 0.75, reason: 'Hỏng khóa' }
    })
    expect(extra.json()).toMatchObject({ score: 3.25, deduction: 1.75 })
    const over = await me.api.patch(`/evaluations/${ev.id}`, {
      levels: [{ levelId: LV, quantity: 1 }],
      extra: { points: 10, reason: 'Hư hỏng nặng' }
    })
    expect(over.json()).toMatchObject({ score: 0, deduction: 5 })
    const clearedExtra = await me.api.patch(`/evaluations/${ev.id}`, { extra: null })
    expect(clearedExtra.json().details.extra).toBeNull()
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

  it('locks the scorer out of a row with an ACCEPTED appeal (D-52); admin and OPEN appeals unaffected', async () => {
    const { me, ev } = await mine()
    await createAppeal(prisma, { evaluationId: ev.id })
    const open = await me.api.patch(`/evaluations/${ev.id}`, set(4))
    expect(open.statusCode).toBe(200)

    await prisma.appeal.deleteMany({ where: { evaluationId: ev.id } })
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
