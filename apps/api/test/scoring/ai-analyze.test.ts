import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createClass, createCriterion, createRoom } from '../helpers/factories'
import { jpegBase64 } from '../helpers/images'
import { aiFailed, aiTimeout, type FakeAiClient } from '../../src/lib/ai'
import type { PrismaClient } from '../../src/lib/prisma'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let ai: FakeAiClient

beforeAll(async () => {
  ;({ app, prisma, clock, ai } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  ai.calls.length = 0
})

async function setup() {
  const room = await createRoom(prisma, { name: 'P101' })
  const a = await createCriterion(prisma, { tab: 'DORM', name: 'Vệ sinh', maxScore: 5 })
  await new Promise((r) => setTimeout(r, 5))
  const b = await createCriterion(prisma, { tab: 'DORM', name: 'Nề nếp', maxScore: 10 })
  await new Promise((r) => setTimeout(r, 5))
  const c = await createCriterion(prisma, { tab: 'DORM', name: 'Gấp chăn', maxScore: 2 })
  const { api, user } = await createActor(app, prisma, {
    role: 'TEACHER',
    isDisciplineTeacher: true
  })
  return { room, a, b, c, api, user }
}

const body = (targetId: string, images = [jpegBase64()]) => ({ tab: 'DORM', targetId, images })

describe('POST /scoring/ai-analyze', () => {
  it('chuẩn hóa kết quả AI, không ghi điểm, ghi 1 lượt AiUsage', async () => {
    const { room, a, b, c, api, user } = await setup()
    ai.queue([
      { criterion_id: a.id, violated: true, score: 2.74, note: 'Rác dưới gầm giường' },
      { criterion_id: b.id, violated: false, score: 3, note: '' },
      { criterion_id: '00000000-0000-4000-8000-000000000000', violated: true, score: 1, note: 'x' }
    ])
    const imgs = [jpegBase64(), jpegBase64()]
    const res = await api.post('/scoring/ai-analyze', body(room.id, imgs))
    expect(res.statusCode).toBe(200)
    expect(res.json().items).toEqual([
      { criterionId: a.id, name: 'Vệ sinh', maxScore: 5, score: 2.5, note: 'Rác dưới gầm giường' },
      { criterionId: b.id, name: 'Nề nếp', maxScore: 10, score: 10, note: 'Không vi phạm' },
      { criterionId: c.id, name: 'Gấp chăn', maxScore: 2, score: 2, note: 'Không vi phạm' }
    ])
    expect(ai.calls).toHaveLength(1)
    expect(ai.calls[0]!.tabLabel).toBe('Kí túc')
    expect(ai.calls[0]!.targetName).toBe('P101')
    expect(ai.calls[0]!.criteria.map((x) => x.id)).toEqual([a.id, b.id, c.id])
    expect(ai.calls[0]!.imagesBase64).toEqual(imgs)
    expect(await prisma.evaluation.count()).toBe(0)
    expect(await prisma.scoringBatch.count()).toBe(0)
    const usage = await prisma.aiUsage.findMany()
    expect(usage).toHaveLength(1)
    expect(usage[0]!.userId).toBe(user.id)
    expect(usage[0]!.kind).toBe('SCORING')
    expect(usage[0]!.createdAt.toISOString()).toBe(clock.now().toISOString())
  })

  it('autoScore=false => 403 auto_score_disabled, không gọi AI, không tính lượt', async () => {
    const { room } = await setup()
    const { api } = await createActor(app, prisma, {
      role: 'TEACHER',
      isDisciplineTeacher: true,
      autoScore: false
    })
    const res = await api.post('/scoring/ai-analyze', body(room.id))
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('auto_score_disabled')
    expect(ai.calls).toHaveLength(0)
    expect(await prisma.aiUsage.count()).toBe(0)
  })

  it('kiểm tra ảnh', async () => {
    const { room, api } = await setup()
    const five = Array.from({ length: 5 }, () => jpegBase64())
    let res = await api.post('/scoring/ai-analyze', body(room.id, five))
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_failed')

    res = await api.post('/scoring/ai-analyze', body(room.id, ['A'.repeat(8_000_000)]))
    expect(res.statusCode).toBe(400)

    res = await api.post(
      '/scoring/ai-analyze',
      body(room.id, ['A'.repeat(6_000_000), 'A'.repeat(6_000_000)])
    )
    expect(res.statusCode).toBe(400)

    res = await api.post('/scoring/ai-analyze', {
      ...body(room.id),
      pad: 'x'.repeat(13 * 1024 * 1024 + 10)
    })
    expect(res.statusCode).toBe(413)
    expect(res.json().error.code).toBe('payload_too_large')

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString(
      'base64'
    )
    res = await api.post('/scoring/ai-analyze', body(room.id, [png]))
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('invalid_image')
    expect(await prisma.aiUsage.count()).toBe(0)
  })

  it('đối tượng / tiêu chí', async () => {
    const { room, api } = await setup()
    const off = await createRoom(prisma, { name: 'P9', scoringEnabled: false })
    let res = await api.post('/scoring/ai-analyze', body(off.id))
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('scoring_disabled')

    res = await api.post('/scoring/ai-analyze', body('00000000-0000-4000-8000-000000000001'))
    expect(res.statusCode).toBe(404)

    const cls = await createClass(prisma, '10A1')
    res = await api.post('/scoring/ai-analyze', {
      tab: 'CLASS',
      targetId: cls.id,
      images: [jpegBase64()]
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('no_criteria')
    expect(room.id).toBeTruthy()
    expect(await prisma.aiUsage.count()).toBe(0)
  })

  it('giới hạn 20 lượt / 10 phút', async () => {
    const { room, api } = await setup()
    for (let i = 0; i < 20; i++) {
      const r = await api.post('/scoring/ai-analyze', body(room.id))
      expect(r.statusCode).toBe(200)
    }
    const over = await api.post('/scoring/ai-analyze', body(room.id))
    expect(over.statusCode).toBe(429)
    expect(over.json().error.code).toBe('rate_limited')
    expect(over.json().error.details.retryAt).toBe('2026-12-09T02:10:00.000Z')
    clock.advance(600_001)
    const again = await api.post('/scoring/ai-analyze', body(room.id))
    expect(again.statusCode).toBe(200)
  })

  it('2 request đồng thời khi đã có 19 lượt => một 200, một 429', async () => {
    const { room, api, user } = await setup()
    await prisma.aiUsage.createMany({
      data: Array.from({ length: 19 }, () => ({
        userId: user.id,
        kind: 'SCORING' as const,
        createdAt: clock.now()
      }))
    })
    const rs = await Promise.all([
      api.post('/scoring/ai-analyze', body(room.id)),
      api.post('/scoring/ai-analyze', body(room.id))
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 429])
  })

  it('AI lỗi vẫn tính lượt ; AI quá giờ => 504', async () => {
    const { room, api } = await setup()
    ai.queue(aiFailed())
    let res = await api.post('/scoring/ai-analyze', body(room.id))
    expect(res.statusCode).toBe(502)
    expect(res.json().error.code).toBe('ai_failed')
    expect(await prisma.aiUsage.count()).toBe(1)
    ai.queue(aiTimeout())
    res = await api.post('/scoring/ai-analyze', body(room.id))
    expect(res.statusCode).toBe(504)
    expect(res.json().error.code).toBe('ai_timeout')
    expect(await prisma.aiUsage.count()).toBe(2)
  })

  it('quyền: HS thường 403, Cờ đỏ 200, PENDING 403', async () => {
    const { room } = await setup()
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await student.api.post('/scoring/ai-analyze', body(room.id))).statusCode).toBe(403)
    const red = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    expect((await red.api.post('/scoring/ai-analyze', body(room.id))).statusCode).toBe(200)
    const pending = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    await prisma.user.update({ where: { id: pending.user.id }, data: { status: 'PENDING' } })
    expect((await pending.api.post('/scoring/ai-analyze', body(room.id))).statusCode).toBe(403)
  })
})
