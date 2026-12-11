import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createBatch,
  createClass,
  makeCategory,
  makeCriterion,
  makeTarget
} from '../helpers/factories'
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
  const cat = await makeCategory(prisma, { name: 'Nội vụ' })
  const target = await makeTarget(prisma, { categoryId: cat.id, name: 'P101' })
  const a = await makeCriterion(prisma, {
    categoryId: cat.id,
    name: 'Vệ sinh',
    maxScore: 10,
    sortOrder: 0,
    levels: [
      { code: 'V1', points: 0.25, unit: 'lỗi' },
      { code: 'V3', points: 3, unit: 'lỗi' }
    ]
  })
  const b = await makeCriterion(prisma, {
    categoryId: cat.id,
    name: 'Giờ giấc',
    maxScore: 5,
    sortOrder: 1,
    levels: [{ code: 'V1', points: 1 }]
  })
  const actor = await createActor(app, prisma, { role, isDisciplineTeacher: role === 'TEACHER' })
  const base = (extra: object = {}) => ({
    batchId: randomUUID(),
    categoryId: cat.id,
    targetId: target.id,
    ...extra
  })
  const score = (items: object[], extra: object = {}) => base({ mode: 'SCORE', items, ...extra })
  const none = [
    { criterionId: a.id, levels: [] },
    { criterionId: b.id, levels: [] }
  ]
  return { cat, target, a, b, base, score, none, ...actor }
}

const KEY = /^evaluations\/2026\/12\/[0-9a-f-]{36}\.jpg$/

describe('POST /scoring/batches — SCORE', () => {
  it('không vi phạm, 0 ảnh ⇒ 201, điểm = tối đa mọi tiêu chí', async () => {
    const { score, none, api } = await setup()
    const res = await api.post('/scoring/batches', score(none))
    expect(res.statusCode).toBe(201)
    const rows = res.json().evaluations
    expect(rows.map((r: { criterionName: string }) => r.criterionName)).toEqual([
      'Vệ sinh',
      'Giờ giấc'
    ])
    expect(rows.map((r: { score: number }) => r.score)).toEqual([10, 5])
    expect(rows.map((r: { deduction: number }) => r.deduction)).toEqual([0, 0])
    expect(rows.every((r: { source: string }) => r.source === 'MANUAL')).toBe(true)
    expect(storage.keys()).toEqual([])
  })

  it('có trừ: V1@0,25 + V3@3 (mỗi mức một lần) ⇒ điểm 6,75, bản chụp đủ mức; ảnh dùng chung', async () => {
    const { score, a, b, cat, target, api, user } = await setup()
    const levels = await prisma.deductionLevel.findMany({
      where: { criterionId: a.id },
      orderBy: { sortOrder: 'asc' }
    })
    const body = score(
      [
        {
          criterionId: a.id,
          levels: [
            { levelId: levels[0]!.id, quantity: 1 },
            { levelId: levels[1]!.id, quantity: 1 }
          ]
        },
        { criterionId: b.id, levels: [] }
      ],
      { images: [jpegBase64(), jpegBase64()] }
    )
    const res = await api.post('/scoring/batches', body)
    expect(res.statusCode).toBe(201)
    const [r0, r1] = res.json().evaluations
    expect(r0).toMatchObject({ score: 6.75, deduction: 3.25, maxScore: 10, photoCount: 2 })
    expect(r0.details.levels).toHaveLength(2)
    expect(r0.details.levels.map((l: { quantity: number }) => l.quantity)).toEqual([1, 1])
    expect(r1).toMatchObject({ score: 5, deduction: 0 })
    const db = await prisma.evaluation.findMany({ where: { batchId: body.batchId } })
    expect(db).toHaveLength(2)
    expect(db[0]!.photoKeys).toEqual(db[1]!.photoKeys)
    expect(db[0]!.photoKeys.every((k) => KEY.test(k))).toBe(true)
    expect(db[0]).toMatchObject({
      categoryId: cat.id,
      categoryName: 'Nội vụ',
      targetId: target.id,
      classId: null,
      targetName: 'P101',
      scorerId: user.id,
      scorerName: user.fullName
    })
  })

  it('vượt trần: V3 + phát sinh 8 trên tiêu chí 10 điểm ⇒ điểm 0, phần thực trừ 10', async () => {
    const { score, a, b, api } = await setup()
    const v3 = await prisma.deductionLevel.findFirstOrThrow({
      where: { criterionId: a.id, code: 'V3' }
    })
    const res = await api.post(
      '/scoring/batches',
      score(
        [
          {
            criterionId: a.id,
            levels: [{ levelId: v3.id, quantity: 1 }],
            extras: [{ points: 8, reason: 'Hư hỏng nặng' }]
          },
          { criterionId: b.id, levels: [] }
        ],
        { images: [jpegBase64()] }
      )
    )
    expect(res.statusCode).toBe(201)
    expect(res.json().evaluations[0]).toMatchObject({ score: 0, deduction: 10 })
  })

  it('phát sinh (nhiều dòng) cộng vào tổng trừ', async () => {
    const { score, a, b, api } = await setup()
    const res = await api.post(
      '/scoring/batches',
      score(
        [
          {
            criterionId: a.id,
            levels: [],
            extras: [
              { points: 1.5, reason: 'Vỡ kính' },
              { points: 0.5, reason: 'Bẩn tường' }
            ]
          },
          { criterionId: b.id, levels: [] }
        ],
        { images: [jpegBase64()] }
      )
    )
    expect(res.statusCode).toBe(201)
    const r0 = res.json().evaluations[0]
    expect(r0).toMatchObject({ score: 8, deduction: 2 })
    expect(r0.details.extras).toEqual([
      { points: 1.5, reason: 'Vỡ kính' },
      { points: 0.5, reason: 'Bẩn tường' }
    ])
  })

  it('có trừ mà 0 ảnh ⇒ 400, không ghi gì', async () => {
    const { score, a, b, api } = await setup()
    const l = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    const res = await api.post(
      '/scoring/batches',
      score([
        { criterionId: a.id, levels: [{ levelId: l.id, quantity: 1 }] },
        { criterionId: b.id, levels: [] }
      ])
    )
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('photos_required')
    expect(await prisma.scoringBatch.count()).toBe(0)
  })

  it('thiếu tiêu chí / lặp tiêu chí / levelId lạ / số lượng sai ⇒ 400 validation_failed', async () => {
    const { score, a, b, none, api } = await setup()
    const lb = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: b.id } })
    const cases: object[][] = [
      [none[0]!],
      [none[0]!, none[0]!, none[1]!],
      [none[0]!, { criterionId: randomUUID(), levels: [] }],
      [{ criterionId: a.id, levels: [{ levelId: lb.id, quantity: 1 }] }, none[1]!],
      [{ criterionId: a.id, levels: [{ levelId: randomUUID(), quantity: 1 }] }, none[1]!]
    ]
    for (const items of cases) {
      const res = await api.post('/scoring/batches', score(items, { images: [jpegBase64()] }))
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('validation_failed')
    }
    const la = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    for (const quantity of [-1, 1.5, 2, 100]) {
      const res = await api.post(
        '/scoring/batches',
        score([{ criterionId: a.id, levels: [{ levelId: la.id, quantity }] }, none[1]!], {
          images: [jpegBase64()]
        })
      )
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('validation_failed')
    }
    expect(await prisma.scoringBatch.count()).toBe(0)
    expect(storage.keys()).toEqual([])
  })

  it('mức lặp trong cùng tiêu chí / phát sinh sai ⇒ 400', async () => {
    const { score, a, none, api } = await setup()
    const la = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    let res = await api.post(
      '/scoring/batches',
      score(
        [
          {
            criterionId: a.id,
            levels: [
              { levelId: la.id, quantity: 1 },
              { levelId: la.id, quantity: 1 }
            ]
          },
          none[1]!
        ],
        { images: [jpegBase64()] }
      )
    )
    expect(res.statusCode).toBe(400)
    res = await api.post(
      '/scoring/batches',
      score([{ criterionId: a.id, levels: [], extras: [{ points: 1, reason: ' ' }] }, none[1]!], {
        images: [jpegBase64()]
      })
    )
    expect(res.statusCode).toBe(400)
  })

  it('tiêu chí đã xóa mềm không bắt buộc; sửa điểm mức sau khi chấm không đổi phiếu cũ', async () => {
    const { score, a, b, none, api } = await setup()
    const la = await prisma.deductionLevel.findFirstOrThrow({
      where: { criterionId: a.id, code: 'V1' }
    })
    const first = await api.post(
      '/scoring/batches',
      score([{ criterionId: a.id, levels: [{ levelId: la.id, quantity: 1 }] }, none[1]!], {
        images: [jpegBase64()]
      })
    )
    expect(first.json().evaluations[0]).toMatchObject({ score: 9.75, deduction: 0.25 })
    await prisma.deductionLevel.update({ where: { id: la.id }, data: { points: 2 } })
    await prisma.deductionLevel.delete({ where: { id: la.id } })
    await prisma.criterion.update({ where: { id: b.id }, data: { deletedAt: new Date() } })
    const row = await prisma.evaluation.findFirstOrThrow({
      where: { batchId: first.json().batchId, criterionId: a.id }
    })
    expect(row.score.toNumber()).toBe(9.75)
    expect((row.details as { levels: { points: number }[] }).levels[0]!.points).toBe(0.25)
    // Còn lại 1 tiêu chí chưa xóa ⇒ phiếu chỉ cần 1 mục
    const next = await api.post('/scoring/batches', score([{ criterionId: a.id, levels: [] }]))
    expect(next.statusCode).toBe(201)
  })
})

describe('POST /scoring/batches — nội dung theo lớp', () => {
  it('targetId là classId, ghi classId + tên lớp', async () => {
    const cls = await createClass(prisma, '10A1')
    const cat = await makeCategory(prisma, { name: 'Nền nếp', targetKind: 'CLASS' })
    const c = await makeCriterion(prisma, { categoryId: cat.id, maxScore: 4 })
    const { api } = await setup()
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      categoryId: cat.id,
      targetId: cls.id,
      mode: 'SCORE',
      items: [{ criterionId: c.id, levels: [] }]
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().evaluations[0]).toMatchObject({ targetId: cls.id, targetName: '10A1' })
    const db = await prisma.evaluation.findFirstOrThrow()
    expect(db).toMatchObject({ classId: cls.id, targetId: null })
  })

  it('lớp đã xóa ⇒ 404', async () => {
    const cls = await createClass(prisma, '9Z', { deletedAt: new Date() })
    const cat = await makeCategory(prisma, { targetKind: 'CLASS' })
    await makeCriterion(prisma, { categoryId: cat.id })
    const { api } = await setup()
    const res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      categoryId: cat.id,
      targetId: cls.id,
      mode: 'SKIP'
    })
    expect(res.statusCode).toBe(404)
  })
})

describe('POST /scoring/batches — SKIP', () => {
  it('mỗi tiêu chí 1 dòng điểm tối đa, không ảnh', async () => {
    const { base, api } = await setup()
    const res = await api.post('/scoring/batches', base({ mode: 'SKIP' }))
    expect(res.statusCode).toBe(201)
    const rows = res.json().evaluations
    expect(rows.map((r: { score: number }) => r.score)).toEqual([10, 5])
    expect(
      rows.every(
        (r: { note: string; source: string }) => r.note === 'Không vi phạm' && r.source === 'SKIP'
      )
    ).toBe(true)
    expect(storage.keys()).toEqual([])
  })

  it('có ảnh ⇒ 400; nội dung không tiêu chí ⇒ no_criteria', async () => {
    const { base, api } = await setup()
    let res = await api.post('/scoring/batches', base({ mode: 'SKIP', images: [jpegBase64()] }))
    expect(res.statusCode).toBe(400)
    const cat = await makeCategory(prisma)
    const t = await makeTarget(prisma, { categoryId: cat.id })
    res = await api.post('/scoring/batches', {
      batchId: randomUUID(),
      categoryId: cat.id,
      targetId: t.id,
      mode: 'SKIP'
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('no_criteria')
  })
})

describe('POST /scoring/batches — REMINDER', () => {
  it('1 ảnh + note ⇒ dòng Nhắc nhở; không ảnh ⇒ 201', async () => {
    const { base, api } = await setup()
    let res = await api.post(
      '/scoring/batches',
      base({ mode: 'REMINDER', images: [jpegBase64()], note: 'Chưa đổ rác' })
    )
    expect(res.statusCode).toBe(201)
    expect(res.json().evaluations).toHaveLength(1)
    expect(res.json().evaluations[0]).toMatchObject({
      criterionId: null,
      criterionName: 'Nhắc nhở',
      maxScore: 0,
      score: 0,
      deduction: 0,
      source: 'REMINDER',
      note: 'Chưa đổ rác',
      photoCount: 1
    })
    res = await api.post('/scoring/batches', base({ mode: 'REMINDER', note: 'Nhắc lại' }))
    expect(res.statusCode).toBe(201)
  })

  it('2 ảnh ⇒ 400; thiếu note ⇒ 400', async () => {
    const { base, api } = await setup()
    let res = await api.post(
      '/scoring/batches',
      base({ mode: 'REMINDER', images: [jpegBase64(), jpegBase64()], note: 'x' })
    )
    expect(res.statusCode).toBe(400)
    res = await api.post('/scoring/batches', base({ mode: 'REMINDER', images: [jpegBase64()] }))
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_failed')
    expect(storage.keys()).toEqual([])
  })
})

describe('POST /scoring/batches — AI đã bỏ', () => {
  it('mode AI/MANUAL ⇒ 400; /scoring/ai-analyze ⇒ 404', async () => {
    const { base, none, api } = await setup()
    for (const mode of ['AI', 'MANUAL']) {
      const res = await api.post('/scoring/batches', base({ mode, items: none }))
      expect(res.statusCode).toBe(400)
    }
    const res = await api.post('/scoring/ai-analyze', { images: [] })
    expect(res.statusCode).toBe(404)
  })
})

describe('POST /scoring/batches — idempotent', () => {
  it('gửi lại cùng batchId ⇒ 200, không trùng dòng, không đổi ảnh', async () => {
    const { score, a, b, api } = await setup()
    const la = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    const payload = score(
      [
        { criterionId: a.id, levels: [{ levelId: la.id, quantity: 1 }] },
        { criterionId: b.id, levels: [] }
      ],
      { images: [jpegBase64()] }
    )
    const first = await api.post('/scoring/batches', payload)
    expect(first.statusCode).toBe(201)
    const keys = storage.keys()
    const second = await api.post('/scoring/batches', payload)
    expect(second.statusCode).toBe(200)
    expect(second.json().evaluations.map((r: { id: string }) => r.id)).toEqual(
      first.json().evaluations.map((r: { id: string }) => r.id)
    )
    expect(await prisma.evaluation.count()).toBe(2)
    expect(storage.keys()).toEqual(keys)
  })

  it('2 request đồng thời cùng batchId ⇒ [200, 201], ảnh của request thua bị xóa', async () => {
    const { score, a, b, api } = await setup()
    const la = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    const payload = score(
      [
        { criterionId: a.id, levels: [{ levelId: la.id, quantity: 1 }] },
        { criterionId: b.id, levels: [] }
      ],
      { images: [jpegBase64(), jpegBase64()] }
    )
    const rs = await Promise.all([
      api.post('/scoring/batches', payload),
      api.post('/scoring/batches', payload)
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 201])
    expect(await prisma.evaluation.count()).toBe(2)
    expect(storage.keys()).toHaveLength(2)
  })

  it('gửi lại sau khi batch bị hoàn tác hết dòng ⇒ 200 rỗng', async () => {
    const { base, api } = await setup()
    const body = base({ mode: 'SKIP' })
    await api.post('/scoring/batches', body)
    await prisma.evaluation.deleteMany({ where: { batchId: body.batchId } })
    const res = await api.post('/scoring/batches', body)
    expect(res.statusCode).toBe(200)
    expect(res.json().evaluations).toEqual([])
    expect(await prisma.evaluation.count()).toBe(0)
  })

  it('người khác dùng lại batchId ⇒ 409 batch_conflict', async () => {
    const { base, api } = await setup()
    const other = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const body = base({ mode: 'SKIP' })
    await api.post('/scoring/batches', body)
    const res = await other.api.post('/scoring/batches', body)
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('batch_conflict')
  })

  it('batchId có sẵn của batch không người chấm ⇒ 409', async () => {
    const { base, api } = await setup()
    const batch = await createBatch(prisma)
    const res = await api.post('/scoring/batches', base({ batchId: batch.id, mode: 'SKIP' }))
    expect(res.statusCode).toBe(409)
  })
})

describe('POST /scoring/batches — lỗi giữa chừng', () => {
  it('đối tượng bị xóa sau khi lưu ảnh ⇒ 404, không còn ảnh/batch', async () => {
    const { score, a, b, target, api } = await setup()
    storage.afterPut = async () => {
      await prisma.scoringTarget.delete({ where: { id: target.id } })
    }
    const la = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    const res = await api.post(
      '/scoring/batches',
      score(
        [
          { criterionId: a.id, levels: [{ levelId: la.id, quantity: 1 }] },
          { criterionId: b.id, levels: [] }
        ],
        { images: [jpegBase64()] }
      )
    )
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('not_found')
    expect(storage.keys()).toEqual([])
    expect(await prisma.scoringBatch.count()).toBe(0)
  })

  it('lưu ảnh thứ 2 lỗi ⇒ 500, không còn ảnh/dòng', async () => {
    const { score, a, b, api } = await setup()
    const la = await prisma.deductionLevel.findFirstOrThrow({ where: { criterionId: a.id } })
    storage.failPutAt = (storage as unknown as { putCount: number }).putCount + 2
    const res = await api.post(
      '/scoring/batches',
      score(
        [
          { criterionId: a.id, levels: [{ levelId: la.id, quantity: 1 }] },
          { criterionId: b.id, levels: [] }
        ],
        { images: [jpegBase64(), jpegBase64()] }
      )
    )
    expect(res.statusCode).toBe(500)
    expect(storage.keys()).toEqual([])
    expect(await prisma.evaluation.count()).toBe(0)
    expect(await prisma.scoringBatch.count()).toBe(0)
  })
})

describe('POST /scoring/batches — đối tượng & quyền', () => {
  it('đối tượng tắt chấm ⇒ scoring_disabled; đối tượng của nội dung khác ⇒ 404', async () => {
    const { cat, base, api } = await setup()
    const off = await makeTarget(prisma, { categoryId: cat.id, name: 'P9', scoringEnabled: false })
    let res = await api.post('/scoring/batches', base({ targetId: off.id, mode: 'SKIP' }))
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('scoring_disabled')
    const foreign = await makeTarget(prisma)
    res = await api.post('/scoring/batches', base({ targetId: foreign.id, mode: 'SKIP' }))
    expect(res.statusCode).toBe(404)
  })

  it('nội dung đã xóa mềm ⇒ 404', async () => {
    const { cat, base, api } = await setup()
    await prisma.scoringCategory.update({ where: { id: cat.id }, data: { deletedAt: new Date() } })
    const res = await api.post('/scoring/batches', base({ mode: 'SKIP' }))
    expect(res.statusCode).toBe(404)
  })

  it('HS thường ⇒ 403; Cờ đỏ ⇒ 201', async () => {
    const { base } = await setup()
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    const denied = await student.api.post('/scoring/batches', base({ mode: 'SKIP' }))
    expect(denied.statusCode).toBe(403)
    expect(denied.json().error.code).toBe('forbidden')
    const flag = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const ok = await flag.api.post('/scoring/batches', base({ mode: 'SKIP' }))
    expect(ok.statusCode).toBe(201)
  })

  it('body > 13 MB ⇒ 413; ảnh PNG ⇒ invalid_image và không lưu gì', async () => {
    const { score, none, api } = await setup()
    const big = await api.post(
      '/scoring/batches',
      score(none, { images: ['A'.repeat(14 * 1024 * 1024)] })
    )
    expect(big.statusCode).toBe(413)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')
    const res = await api.post('/scoring/batches', score(none, { images: [png] }))
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('invalid_image')
    expect(storage.keys()).toEqual([])
    expect(await prisma.scoringBatch.count()).toBe(0)
  })
})
