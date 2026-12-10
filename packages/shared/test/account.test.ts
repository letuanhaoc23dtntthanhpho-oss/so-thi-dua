import { describe, expect, it } from 'vitest'
import { canResubmit, deletedAccountPurgeCutoff, normalizeEmail } from '../src/account'

const t0 = new Date('2026-12-09T03:00:00Z')
const at = (ms: number) => new Date(t0.getTime() + ms)

describe('account rules', () => {
  it('dưới 3 lần từ chối được gửi lại ngay', () => {
    expect(canResubmit({ rejectCount: 2, lastRejectedAt: t0 }, t0)).toEqual({ allowed: true })
  })
  it('từ 3 lần: 9 phút 59 giây vẫn khóa, trả retryAt', () => {
    expect(canResubmit({ rejectCount: 3, lastRejectedAt: t0 }, at(599_000))).toEqual({
      allowed: false,
      retryAt: at(600_000)
    })
  })
  it('từ 3 lần: đủ 10 phút thì mở', () => {
    expect(canResubmit({ rejectCount: 3, lastRejectedAt: t0 }, at(600_000))).toEqual({
      allowed: true
    })
  })
  it('normalizeEmail', () => {
    expect(normalizeEmail('  An@Truong.VN ')).toBe('an@truong.vn')
  })
})

describe('deletedAccountPurgeCutoff', () => {
  const iso = (s: string) => deletedAccountPurgeCutoff(new Date(s)).toISOString()
  it('00:00 VN cùng ngày lịch VN lùi 12 tháng', () => {
    expect(iso('2026-12-09T02:00:00Z')).toBe('2025-12-08T17:00:00.000Z')
    expect(iso('2026-12-08T17:30:00Z')).toBe('2025-12-08T17:00:00.000Z')
  })
  it('29/2 ⇒ ngày cuối tháng', () => {
    expect(iso('2028-02-29T05:00:00Z')).toBe('2027-02-27T17:00:00.000Z')
  })
})
