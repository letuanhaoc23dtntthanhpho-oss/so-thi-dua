import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createBatch, createClass, createCriterion, createRoom } from '../helpers/factories'
import { jpegBase64 } from '../helpers/images'
import type { InMemoryStorage } from '../../src/lib/storage'
import type { PrismaClient } from '../../src/lib/prisma'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let storage: InMemoryStorage

beforeAll(async () => {
  ;({ app, prisma, clock, storage } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  storage.afterPut = undefined
  storage.failPutAt = undefined
  for (const k of storage.keys()) await storage.delete(k)
})

async function setup(role: 'TEACHER' | 'STUDENT' = 'TEACHER') {
  const room = await createRoom(prisma, { name: 'P101' })
  const a = await createCriterion(prisma, { tab: 'DORM', name: 'Vệ sinh', maxScore: 5 })
  await new Promise((r) => setTimeout(r, 5))
  const b = await createCriterion(prisma, { tab: 'DORM', name: 'Nề nếp', maxScore: 10 })
  const actor = await createActor(app, prisma, { role, isDisciplineTeacher: role === 'TEACHER' })
  return { room, a, b, ...actor }
}

const KEY = /^evaluations\/2026\/12\/[0-9a-f-]{36}\.jpg$/

describe('POST /scoring/batches — AI', () => {
  it('lưu 2 dòng, tên/điểm tối đa lấy từ DB, ảnh dùng chung', async () => {
    const { room, a, b, api, user } = await setup()
    const batchId = randomUUID()
    const res = await api.post('/scoring/batches', {
      batchId,
      mode: 'AI',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64(), jpegBase64()],
      items: [
        { criterionId: a.id, score: 3.5, name: 'X', maxScore: 100 },
        { criterionId: b.id, score: 10 }
      ]
    })
    expect(res.statusCode).toBe(201)
    const rows = res.json().evaluations
    expect(res.json().batchId).toBe(batchId)
    expect(rows).toHaveLength(2)
    expect(rows.map((r: { criterionName: string }) => r.criterionName)).toEqual([
      'Vệ sinh',
      'Nề nếp'
    ])
    expect(rows.map((r: { maxScore: number }) => r.maxScore)).toEqual([5, 10])
    expect(rows.every((r: { source: string }) => r.source === 'AI')).toBe(true)
    expect(rows[0].createdAt).toBe('2026-12-09T02:00:00.000Z')
    const db = await prisma.evaluation.findMany({ where: { batchId } })
    expect(db).toHaveLength(2)
    expect(db[0]!.photoKeys).toHaveLength(2)
    expect(db[0]!.photoKeys).toEqual(db[1]!.photoKeys)
    expect(db[0]!.photoKeys.every((k) => KEY.test(k))).toBe(true)
    expect(storage.keys()).toHaveLength(2)
    expect(db[0]!.scorerName).toBe(user.fullName)
    expect(db[0]!.scorerId).toBe(user.id)
  })

  it('thiếu tiêu chí ⇒ criteria_mismatch; điểm lẻ/vượt ⇒ invalid_score', async () => {
    const { room, a, b, api } = await setup()
    const base = { mode: 'AI', tab: 'DORM', targetId: room.id, images: [jpegBase64()] }
    let res = await api.post('/scoring/batches', {
      ...base,
      batchId: randomUUID(),
      items: [{ criterionId: a.id, score: 3 }]
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('criteria_mismatch')
    res = await api.post('/scoring/batches', {
      ...base,
      batchId: randomUUID(),
      items: [
        { criterionId: a.id, score: 2.3 },
        { criterionId: b.id, score: 1 }
      ]
    })
    expect(res.json().error.code).toBe('invalid_score')
    res = await api.post('/scoring/batches', {
      ...base,
      batchId: randomUUID(),
      items: [
        { criterionId: a.id, score: 5.5 },
        { criterionId: b.id, score: 1 }
      ]
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('invalid_score')
    expect(storage.keys()).toEqual([])
  })
})

describe('POST /scoring/batches — MANUAL', () => {
  it('1 ảnh + 1 tiêu chí ⇒ 201', async () => {
    const { room, b, api } = await setup()
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64()],
      items: [{ criterionId: b.id, score: 7.5, note: 'Bừa bộn' }]
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().evaluations).toHaveLength(1)
    expect(res.json().evaluations[0]).toMatchObject({
      source: 'MANUAL',
      score: 7.5,
      note: 'Bừa bộn'
    })
  })

  it('tiêu chí tab khác ⇒ invalid_criterion; 0 ảnh ⇒ validation_failed', async () => {
    const { room, api } = await setup()
    const other = await createCriterion(prisma, { tab: 'AREA', name: 'Khác' })
    let res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64()],
      items: [{ criterionId: other.id, score: 1 }]
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('invalid_criterion')
    res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: [],
      items: [{ criterionId: other.id, score: 1 }]
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_failed')
  })
})

describe('POST /scoring/batches — SKIP', () => {
  it('mỗi tiêu chí 1 dòng điểm tối đa, không ảnh', async () => {
    const { room, api } = await setup()
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'SKIP',
      tab: 'DORM',
      targetId: room.id
    })
    expect(res.statusCode).toBe(201)
    const rows = res.json().evaluations
    expect(rows.map((r: { score: number }) => r.score)).toEqual([5, 10])
    expect(
      rows.every(
        (r: { note: string; source: string }) => r.note === 'Không vi phạm' && r.source === 'SKIP'
      )
    ).toBe(true)
    expect(storage.keys()).toEqual([])
    const db = await prisma.evaluation.findMany()
    expect(db.every((r) => r.photoKeys.length === 0)).toBe(true)
  })

  it('có ảnh ⇒ 400; tab không tiêu chí ⇒ no_criteria', async () => {
    const { room, api } = await setup()
    let res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'SKIP',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64()]
    })
    expect(res.statusCode).toBe(400)
    const area = await prisma.area.create({ data: { name: 'Sân' } })
    res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'SKIP',
      tab: 'AREA',
      targetId: area.id
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('no_criteria')
  })
})

describe('POST /scoring/batches — REMINDER', () => {
  it('1 ảnh + note ⇒ dòng Nhắc nhở; không ảnh ⇒ 201', async () => {
    const { room, api } = await setup()
    let res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'REMINDER',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64()],
      note: 'Chưa đổ rác'
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().evaluations).toHaveLength(1)
    expect(res.json().evaluations[0]).toMatchObject({
      criterionId: null,
      criterionName: 'Nhắc nhở',
      maxScore: 0,
      score: 0,
      source: 'REMINDER',
      note: 'Chưa đổ rác',
      photoCount: 1
    })
    res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'REMINDER',
      tab: 'DORM',
      targetId: room.id,
      note: 'Nhắc lại'
    })
    expect(res.statusCode).toBe(201)
  })

  it('2 ảnh ⇒ 400; thiếu note ⇒ 400', async () => {
    const { room, api } = await setup()
    const base = { batchId: randomUUID(), mode: 'REMINDER', tab: 'DORM', targetId: room.id }
    let res = await api.post('/scoring/batches', {
      ...base,
      images: [jpegBase64(), jpegBase64()],
      note: 'x'
    })
    expect(res.statusCode).toBe(400)
    res = await api.post('/scoring/batches', { ...base, images: [jpegBase64()] })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_failed')
    expect(storage.keys()).toEqual([])
  })
})

describe('POST /scoring/batches — idempotent', () => {
  const skip = (batchId: string, targetId: string) => ({
    batchId,
    mode: 'SKIP',
    tab: 'DORM',
    targetId
  })

  it('gửi lại cùng batchId ⇒ 200, không trùng dòng, không đổi ảnh', async () => {
    const { room, a, api } = await setup()
    const payload = {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64()],
      items: [{ criterionId: a.id, score: 2 }]
    }
    const first = await api.post('/scoring/batches', payload)
    expect(first.statusCode).toBe(201)
    const keys = storage.keys()
    const second = await api.post('/scoring/batches', payload)
    expect(second.statusCode).toBe(200)
    expect(second.json().evaluations.map((r: { id: string }) => r.id)).toEqual(
      first.json().evaluations.map((r: { id: string }) => r.id)
    )
    expect(await prisma.evaluation.count()).toBe(1)
    expect(storage.keys()).toEqual(keys)
  })

  it('2 request đồng thời cùng batchId ⇒ [200, 201], ảnh của request thua bị xóa', async () => {
    const { room, a, b, api } = await setup()
    const payload = {
      batchId: randomUUID(),
      mode: 'AI',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64(), jpegBase64()],
      items: [
        { criterionId: a.id, score: 1 },
        { criterionId: b.id, score: 2 }
      ]
    }
    const rs = await Promise.all([
      api.post('/scoring/batches', payload),
      api.post('/scoring/batches', payload)
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 201])
    expect(await prisma.evaluation.count()).toBe(2)
    expect(storage.keys()).toHaveLength(2)
  })

  it('gửi lại sau khi batch bị hoàn tác hết dòng ⇒ 200 rỗng', async () => {
    const { room, api } = await setup()
    const batchId = randomUUID()
    await api.post('/scoring/batches', skip(batchId, room.id))
    await prisma.evaluation.deleteMany({ where: { batchId } })
    const res = await api.post('/scoring/batches', skip(batchId, room.id))
    expect(res.statusCode).toBe(200)
    expect(res.json().evaluations).toEqual([])
    expect(await prisma.evaluation.count()).toBe(0)
  })

  it('người khác dùng lại batchId ⇒ 409 batch_conflict', async () => {
    const { room, api } = await setup()
    const other = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const batchId = randomUUID()
    await api.post('/scoring/batches', skip(batchId, room.id))
    const res = await other.api.post('/scoring/batches', skip(batchId, room.id))
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('batch_conflict')
  })

  it('batchId có sẵn của batch không người chấm ⇒ 409', async () => {
    const { room, api } = await setup()
    const batch = await createBatch(prisma)
    const res = await api.post('/scoring/batches', skip(batch.id, room.id))
    expect(res.statusCode).toBe(409)
  })
})

describe('POST /scoring/batches — lỗi giữa chừng', () => {
  it('đối tượng bị xóa sau khi lưu ảnh ⇒ 404, không còn ảnh/batch', async () => {
    const { room, a, api } = await setup()
    storage.afterPut = async () => {
      await prisma.room.delete({ where: { id: room.id } })
    }
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64()],
      items: [{ criterionId: a.id, score: 1 }]
    })
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('not_found')
    expect(storage.keys()).toEqual([])
    expect(await prisma.scoringBatch.count()).toBe(0)
  })

  it('lưu ảnh thứ 2 lỗi ⇒ 500, không còn ảnh/dòng', async () => {
    const { room, a, b, api } = await setup()
    // putCount của kho tích lũy giữa các test: tính mốc lỗi tương đối
    storage.failPutAt = (storage as unknown as { putCount: number }).putCount + 2
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'AI',
      tab: 'DORM',
      targetId: room.id,
      images: [jpegBase64(), jpegBase64()],
      items: [
        { criterionId: a.id, score: 1 },
        { criterionId: b.id, score: 2 }
      ]
    })
    expect(res.statusCode).toBe(500)
    expect(storage.keys()).toEqual([])
    expect(await prisma.evaluation.count()).toBe(0)
    expect(await prisma.scoringBatch.count()).toBe(0)
  })
})

describe('POST /scoring/batches — đối tượng & quyền', () => {
  it('phòng tắt chấm ⇒ scoring_disabled', async () => {
    const { api } = await setup()
    const off = await createRoom(prisma, { name: 'P9', scoringEnabled: false })
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'SKIP',
      tab: 'DORM',
      targetId: off.id
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('scoring_disabled')
  })

  it('lớp đã xóa ⇒ 404', async () => {
    const { api } = await setup()
    const c = await createClass(prisma, '9Z', { deletedAt: new Date() })
    await createCriterion(prisma, { tab: 'CLASS', name: 'Học tập' })
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'SKIP',
      tab: 'CLASS',
      targetId: c.id
    })
    expect(res.statusCode).toBe(404)
  })

  it('HS thường ⇒ 403; Cờ đỏ ⇒ 201', async () => {
    const { room } = await setup()
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    const body = (id: string) => ({ batchId: id, mode: 'SKIP', tab: 'DORM', targetId: room.id })
    const denied = await student.api.post('/scoring/batches', body(randomUUID()))
    expect(denied.statusCode).toBe(403)
    expect(denied.json().error.code).toBe('forbidden')
    const flag = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const ok = await flag.api.post('/scoring/batches', body(randomUUID()))
    expect(ok.statusCode).toBe(201)
  })

  it('body > 13 MB ⇒ 413; ảnh PNG ⇒ invalid_image và không lưu gì', async () => {
    const { room, a, api } = await setup()
    const big = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: ['A'.repeat(14 * 1024 * 1024)],
      items: [{ criterionId: a.id, score: 1 }]
    })
    expect(big.statusCode).toBe(413)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      mode: 'MANUAL',
      tab: 'DORM',
      targetId: room.id,
      images: [png],
      items: [{ criterionId: a.id, score: 1 }]
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('invalid_image')
    expect(storage.keys()).toEqual([])
    expect(await prisma.scoringBatch.count()).toBe(0)
  })
})
