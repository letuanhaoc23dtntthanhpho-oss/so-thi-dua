import { describe, expect, it } from 'vitest'
import {
  aiAnalyzeSchema,
  evaluationPatchSchema,
  weekHistoryQuerySchema,
  scoringBatchSchema,
  scoringTargetsQuerySchema,
  undoSchema
} from '../src'

const id = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const id2 = '4f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const img = (n: number) => 'x'.repeat(n)
const base = { batchId: id, tab: 'DORM', targetId: id2 }
const item = { criterionId: id, score: 1 }

describe('aiAnalyzeSchema', () => {
  const ok = (images: string[]) => aiAnalyzeSchema.safeParse({ tab: 'DORM', targetId: id, images })
  it('1..4 ảnh', () => {
    expect(ok([]).success).toBe(false)
    expect(ok([img(10), img(10), img(10), img(10), img(10)]).success).toBe(false)
    expect(ok([img(7_999_999)]).success).toBe(true)
  })
  it('giới hạn mỗi ảnh', () => {
    const r = ok([img(8_000_000)])
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error!.issues)).toContain('Mỗi ảnh phải nhỏ hơn 8.000.000 ký tự base64')
  })
  it('giới hạn tổng', () => {
    const r = ok([img(6_000_000), img(6_000_000)])
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error!.issues)).toContain('Tổng dung lượng ảnh vượt giới hạn')
    expect(ok([img(5_999_999), img(5_999_999)]).success).toBe(true)
  })
})

describe('scoringTargetsQuerySchema', () => {
  it('tab bắt buộc, q ≤ 100', () => {
    expect(scoringTargetsQuerySchema.safeParse({}).success).toBe(false)
    expect(scoringTargetsQuerySchema.safeParse({ tab: 'AREA', q: 'a'.repeat(101) }).success).toBe(
      false
    )
    expect(scoringTargetsQuerySchema.safeParse({ tab: 'AREA', q: 'a' }).success).toBe(true)
  })
})

describe('scoringBatchSchema', () => {
  const p = (v: object) => scoringBatchSchema.safeParse({ ...base, ...v })
  it('AI', () => {
    expect(p({ mode: 'AI', images: [img(5)], items: [item] }).success).toBe(true)
    expect(p({ mode: 'AI', images: [], items: [item] }).success).toBe(false)
    expect(p({ mode: 'AI', images: [img(5)], items: [] }).success).toBe(false)
  })
  it('MANUAL đúng 1 ảnh, 1 item', () => {
    expect(p({ mode: 'MANUAL', images: [], items: [item] }).success).toBe(false)
    expect(p({ mode: 'MANUAL', images: [img(5), img(5)], items: [item] }).success).toBe(false)
    expect(p({ mode: 'MANUAL', images: [img(5)], items: [item, item] }).success).toBe(false)
    expect(p({ mode: 'MANUAL', images: [img(5)], items: [item] }).success).toBe(true)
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
  it('mode lạ và trường lạ', () => {
    expect(p({ mode: 'OTHER' }).success).toBe(false)
    const r = p({
      mode: 'MANUAL',
      images: [img(5)],
      items: [{ ...item, name: 'X', maxScore: 100 }]
    })
    expect(r.success).toBe(true)
    if (r.success && r.data.mode === 'MANUAL') {
      expect(r.data.items[0]).not.toHaveProperty('name')
      expect(r.data.items[0]).not.toHaveProperty('maxScore')
    }
  })
})

describe('weekHistoryQuerySchema', () => {
  it('mặc định', () => {
    expect(weekHistoryQuerySchema.parse({})).toEqual({ tab: 'ALL', page: 1, pageSize: 50 })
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
    expect(evaluationPatchSchema.safeParse({ score: 1.5 }).success).toBe(true)
  })
  it('undo 1..100 id', () => {
    expect(undoSchema.safeParse({ evaluationIds: [] }).success).toBe(false)
    expect(undoSchema.safeParse({ evaluationIds: Array(101).fill(id) }).success).toBe(false)
    expect(undoSchema.safeParse({ evaluationIds: [id] }).success).toBe(true)
  })
})
