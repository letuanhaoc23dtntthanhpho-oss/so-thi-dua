import { describe, expect, it } from 'vitest'
import {
  evaluationPatchSchema,
  weekHistoryQuerySchema,
  scoringBatchSchema,
  scoringTargetsQuerySchema,
  undoSchema
} from '../src'

const id = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const id2 = '4f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const img = (n: number) => 'x'.repeat(n)
const base = { batchId: id, categoryId: id, targetId: id2 }

describe('scoringTargetsQuerySchema', () => {
  it('categoryId bắt buộc, q ≤ 100', () => {
    expect(scoringTargetsQuerySchema.safeParse({}).success).toBe(false)
    expect(
      scoringTargetsQuerySchema.safeParse({ categoryId: id, q: 'a'.repeat(101) }).success
    ).toBe(false)
    expect(scoringTargetsQuerySchema.safeParse({ categoryId: id, q: 'a' }).success).toBe(true)
  })
})

describe('scoringBatchSchema', () => {
  const p = (v: object) => scoringBatchSchema.safeParse({ ...base, ...v })
  const sc = { criterionId: id, levels: [{ levelId: id2, quantity: 1 }] }
  it('SCORE', () => {
    const ok = p({ mode: 'SCORE', items: [sc] })
    expect(ok.success && ok.data.mode === 'SCORE' && ok.data.images).toEqual([])
    expect(p({ mode: 'SCORE', images: [img(5)], items: [sc] }).success).toBe(true)
    expect(p({ mode: 'SCORE', images: Array(4).fill(img(5)), items: [sc] }).success).toBe(false)
    expect(p({ mode: 'SCORE', items: [] }).success).toBe(false)
    expect(p({ mode: 'SCORE', items: Array(51).fill(sc) }).success).toBe(false)
  })
  it('số lượng 0 hoặc 1 (D-116)', () => {
    const q = (quantity: number) =>
      p({ mode: 'SCORE', items: [{ criterionId: id, levels: [{ levelId: id2, quantity }] }] })
        .success
    expect(q(0)).toBe(true)
    expect(q(1)).toBe(true)
    expect(q(2)).toBe(false)
    expect(q(-1)).toBe(false)
    expect(q(1.5)).toBe(false)
  })
  it('phát sinh: 0,25..10 bước 0,25, lý do bắt buộc', () => {
    const e = (extra: unknown) =>
      p({ mode: 'SCORE', items: [{ criterionId: id, levels: [], extra }] }).success
    expect(e({ points: 0.25, reason: 'vỡ kính' })).toBe(true)
    expect(e({ points: 10, reason: 'x' })).toBe(true)
    expect(e(null)).toBe(true)
    expect(e({ points: 0, reason: 'x' })).toBe(false)
    expect(e({ points: 10.25, reason: 'x' })).toBe(false)
    expect(e({ points: 0.3, reason: 'x' })).toBe(false)
    expect(e({ points: 1, reason: '  ' })).toBe(false)
    expect(e({ points: 1, reason: 'x'.repeat(201) })).toBe(false)
  })
  it('SKIP', () => {
    expect(p({ mode: 'SKIP', images: ['x'] }).success).toBe(false)
    expect(p({ mode: 'SKIP' }).success).toBe(true)
  })
  it('REMINDER', () => {
    expect(p({ mode: 'REMINDER', images: [img(5), img(5)], note: 'a' }).success).toBe(false)
    const r = p({ mode: 'REMINDER', note: '   ' })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error!.issues)).toContain('Vui lòng nhập nội dung nhắc nhở')
    const ok = p({ mode: 'REMINDER', note: ' nhắc ' })
    expect(ok.success && ok.data.mode === 'REMINDER' && ok.data.images).toEqual([])
    expect(ok.success && ok.data.mode === 'REMINDER' && ok.data.note).toBe('nhắc')
  })
  it('mode lạ (AI, MANUAL) bị từ chối', () => {
    expect(p({ mode: 'AI' }).success).toBe(false)
    expect(p({ mode: 'MANUAL' }).success).toBe(false)
  })
})

describe('weekHistoryQuerySchema', () => {
  it('mặc định', () => {
    expect(weekHistoryQuerySchema.parse({})).toEqual({ page: 1, pageSize: 50 })
  })
  it('weekStart phải là Thứ 2', () => {
    const r = weekHistoryQuerySchema.safeParse({ weekStart: '2026-12-08' })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error!.issues)).toContain('Tuần phải bắt đầu bằng Thứ 2 (YYYY-MM-DD)')
    expect(weekHistoryQuerySchema.safeParse({ weekStart: '2026-12-07' }).success).toBe(true)
  })
  it('pageSize ≤ 100, ép kiểu từ query string', () => {
    expect(weekHistoryQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false)
    expect(weekHistoryQuerySchema.parse({ page: '2', pageSize: '10' })).toMatchObject({
      page: 2,
      pageSize: 10
    })
  })
})

describe('evaluationPatchSchema / undoSchema', () => {
  it('patch không rỗng', () => {
    expect(evaluationPatchSchema.safeParse({}).success).toBe(false)
    expect(evaluationPatchSchema.safeParse({ note: null }).success).toBe(true)
    expect(
      evaluationPatchSchema.safeParse({ levels: [{ levelId: id, quantity: 1 }] }).success
    ).toBe(true)
    expect(evaluationPatchSchema.safeParse({ extra: null }).success).toBe(true)
  })
  it('undo 1..100 id', () => {
    expect(undoSchema.safeParse({ evaluationIds: [] }).success).toBe(false)
    expect(undoSchema.safeParse({ evaluationIds: Array(101).fill(id) }).success).toBe(false)
    expect(undoSchema.safeParse({ evaluationIds: [id] }).success).toBe(true)
  })
})
