import { describe, expect, it } from 'vitest'
import {
  appealAcceptSchema,
  appealCreateSchema,
  appealListQuerySchema,
  appealRejectSchema,
  resultsQuerySchema
} from '../src/schemas/appeals'

const id = '3f1c2b9e-8a41-4d7e-9b5a-0c2d6e7f8a90'

describe('appealCreateSchema', () => {
  it('trim và kiểm', () => {
    expect(appealCreateSchema.parse({ evaluationId: id, reason: '  Phòng đã dọn  ' }).reason).toBe(
      'Phòng đã dọn'
    )
    const r = appealCreateSchema.safeParse({ evaluationId: id, reason: '   ' })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error?.issues)).toContain('Vui lòng nhập lý do')
    expect(
      appealCreateSchema.safeParse({ evaluationId: id, reason: 'x'.repeat(501) }).success
    ).toBe(false)
    expect(
      appealCreateSchema.safeParse({
        evaluationId: id,
        reason: 'a',
        evidence: 'x'.repeat(8_000_000)
      }).success
    ).toBe(false)
    expect(appealCreateSchema.safeParse({ evaluationId: 'abc', reason: 'a' }).success).toBe(false)
  })
})

describe('appealListQuerySchema', () => {
  it('mặc định và lỗi', () => {
    expect(appealListQuerySchema.parse({})).toEqual({ status: 'OPEN', page: 1, pageSize: 15 })
    expect(appealListQuerySchema.safeParse({ status: 'ACCEPTED' }).success).toBe(false)
    expect(appealListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false)
  })
})

describe('accept / reject', () => {
  it('kiểm', () => {
    expect(appealAcceptSchema.parse({ newScore: 4.5 }).newScore).toBe(4.5)
    expect(appealAcceptSchema.safeParse({}).success).toBe(false)
    const r = appealRejectSchema.safeParse({ note: '  ' })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error?.issues)).toContain('Vui lòng nhập lý do từ chối')
  })
})

describe('resultsQuerySchema', () => {
  it('kế thừa historyQuery', () => {
    const q = resultsQuerySchema.parse({})
    expect(q.categoryId).toBeUndefined()
    expect(q.page).toBe(1)
    expect(q.classId).toBeUndefined()
    expect(resultsQuerySchema.safeParse({ classId: 'abc' }).success).toBe(false)
    expect(resultsQuerySchema.safeParse({ weekStart: '2026-12-08' }).success).toBe(false)
  })
})
