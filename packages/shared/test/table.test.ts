import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { dateRangeShape, refineDateRange, withPage } from '../src/table'

describe('withPage', () => {
  const s = withPage({ q: z.string().optional() })
  it('mặc định page 1, pageSize 15', () => {
    expect(s.parse({})).toEqual({ page: 1, pageSize: 15 })
  })
  it('coerce chuỗi và chặn pageSize > 100', () => {
    expect(s.parse({ page: '2', pageSize: '50' })).toEqual({ page: 2, pageSize: 50 })
    expect(s.safeParse({ pageSize: '200' }).success).toBe(false)
  })
})

describe('dateRangeShape', () => {
  const s = refineDateRange(z.object(dateRangeShape))
  it('hợp lệ', () => {
    expect(s.safeParse({ from: '2026-12-01', to: '2026-12-09' }).success).toBe(true)
    expect(s.safeParse({}).success).toBe(true)
  })
  it('từ > đến bị lỗi', () => {
    expect(s.safeParse({ from: '2026-12-09', to: '2026-12-01' }).success).toBe(false)
  })
  it('quá 92 ngày: range_too_long', () => {
    const r = s.safeParse({ from: '2026-01-01', to: '2026-04-04' }) // 94 ngày
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error?.issues)).toContain('range_too_long')
    expect(s.safeParse({ from: '2026-01-01', to: '2026-04-02' }).success).toBe(true) // 92 ngày
  })
})
