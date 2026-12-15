import { describe, expect, it } from 'vitest'
import {
  averageOf,
  decideReasonRequired,
  failedMonths,
  periodScoreRank,
  excellentQuota,
  monthsOf,
  periodLabel,
  quarterOf,
  quotaScopes,
  suggestRanks,
  workingDaysDeadline,
  type SuggestInput
} from '../src'

const person = (key: string, average: number, over: Partial<SuggestInput> = {}): SuggestInput => ({
  key,
  average,
  group: 'Giáo viên',
  head: 'OK',
  failed: 'NONE',
  ...over
})

describe('kỳ quý, năm', () => {
  it('đổi tháng sang quý và ngược lại', () => {
    expect(quarterOf('2026-12')).toBe('2026-Q4')
    expect(quarterOf('2026-01')).toBe('2026-Q1')
    expect(quarterOf('2026-03')).toBe('2026-Q1')
    expect(quarterOf('2026-04')).toBe('2026-Q2')
    expect(monthsOf('2026-Q4')).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(monthsOf('2026')).toHaveLength(12)
    expect(monthsOf('2026')[0]).toBe('2026-01')
    expect(periodLabel('2026-Q4')).toBe('Quý IV năm 2026')
    expect(periodLabel('2026')).toBe('Năm 2026')
  })
  it('trung bình bỏ tháng không đánh giá, không chia cho 0', () => {
    expect(averageOf([90, null, 85.55])).toEqual({ average: 87.78, count: 2 })
    expect(averageOf([null, null])).toEqual({ average: null, count: 0 })
    expect(averageOf([0, 100])).toEqual({ average: 50, count: 2 })
  })
  it('rơi đúng nửa thì làm tròn lên, không lệch vì số thực', () => {
    // So với phép cộng số nguyên (điểm × 100) trên mọi cặp điểm quanh các ngưỡng xếp loại
    const wrong: string[] = []
    for (const base of [4950, 6950, 8950])
      for (let x = base; x < base + 100; x++)
        for (let y = base; y < base + 100; y++) {
          const want = Math.floor((x + y + 1) / 2) / 100
          const got = averageOf([x / 100, y / 100]).average
          if (got !== want) wrong.push(`${x / 100} + ${y / 100}: ${got}, đúng ${want}`)
        }
    expect(wrong.slice(0, 5)).toEqual([])
  })
})

describe('chỉ tiêu xuất sắc', () => {
  it('không quá 20% số người xếp Hoàn thành tốt', () => {
    expect(excellentQuota(50, 45, 20)).toBe(7)
    expect(excellentQuota(6, 6, 20)).toBe(1)
    expect(excellentQuota(10, 4, 20)).toBe(0)
    expect(excellentQuota(50, 45, 25)).toBe(9)
  })
  it('nhóm dưới 5 người được chọn 1 nếu có người đủ điều kiện', () => {
    expect(excellentQuota(4, 4, 20)).toBe(1)
    expect(excellentQuota(4, 0, 20)).toBe(0)
  })
  it('gợi ý theo điểm từ cao xuống', () => {
    const items = Array.from({ length: 12 }, (_, i) => person(`p${i}`, 99 - i * 0.5))
    const s = suggestRanks(items, 20)
    expect(s.get('p0')).toEqual({ rank: 'EXCELLENT', note: null })
    expect(s.get('p1')).toEqual({ rank: 'EXCELLENT', note: null })
    expect(s.get('p2')).toEqual({ rank: 'GOOD', note: 'QUOTA' })
  })
  it('bằng điểm ở ranh giới: không tự chọn ai', () => {
    const items = [
      person('a', 98),
      person('b', 95),
      person('c', 95),
      person('d', 91),
      ...Array.from({ length: 8 }, (_, i) => person(`x${i}`, 80))
    ]
    const s = suggestRanks(items, 20)
    expect(s.get('a')?.rank).toBe('EXCELLENT')
    expect(s.get('b')).toEqual({ rank: 'GOOD', note: 'TIE' })
    expect(s.get('c')).toEqual({ rank: 'GOOD', note: 'TIE' })
    expect(s.get('d')).toEqual({ rank: 'GOOD', note: 'QUOTA' })
  })
  it('người đứng đầu chưa đủ điều kiện, người có tháng không hoàn thành: tối đa mức tốt và không chiếm chỉ tiêu', () => {
    const s = suggestRanks(
      [
        person('pht', 97, { group: 'Quản lý', head: 'LOW' }),
        person('cho', 97, { group: 'Quản lý', head: 'PENDING' }),
        person('f', 96, { failed: 'SOME' }),
        person('ok', 91),
        person('low', 49.99),
        person('mid', 69.99)
      ],
      20
    )
    expect(s.get('pht')).toEqual({ rank: 'GOOD', note: 'HEAD' })
    expect(s.get('cho')).toEqual({ rank: 'GOOD', note: 'HEAD_PENDING' })
    expect(s.get('f')).toEqual({ rank: 'GOOD', note: 'FAILED_MONTH' })
    expect(s.get('low')?.rank).toBe('FAILED')
    expect(s.get('mid')?.rank).toBe('COMPLETED')
  })
  it('mọi tháng đều Không hoàn thành: cả kỳ Không hoàn thành dù điểm cao, không chiếm chỉ tiêu', () => {
    const s = suggestRanks([person('x', 95, { failed: 'ALL' })], 20)
    expect(s.get('x')).toEqual({ rank: 'FAILED', note: 'FAILED_MONTH' })
    const m = (total: number | null, rank: 'GOOD' | 'FAILED' | null) => ({ total, rank })
    expect(failedMonths([m(95, 'FAILED'), m(null, null)])).toBe('ALL')
    expect(failedMonths([m(95, 'FAILED'), m(80, 'GOOD')])).toBe('SOME')
    expect(failedMonths([m(80, 'GOOD'), m(null, null)])).toBe('NONE')
    expect(failedMonths([])).toBe('NONE')
    expect(periodScoreRank(95, 'ALL')).toBe('FAILED')
    expect(periodScoreRank(95, 'SOME')).toBe('EXCELLENT')
  })
  it('khi nào phải ghi lý do', () => {
    expect(decideReasonRequired('GOOD', 'GOOD', 'NONE')).toBe(false)
    expect(decideReasonRequired('COMPLETED', 'GOOD', 'NONE')).toBe(true)
    expect(decideReasonRequired('GOOD', 'GOOD', 'SOME')).toBe(true)
    expect(decideReasonRequired('COMPLETED', 'COMPLETED', 'SOME')).toBe(false)
    expect(decideReasonRequired('FAILED', 'FAILED', 'ALL')).toBe(false)
  })
  it('chỉ tiêu toàn trường chặn tổng các nhóm nhỏ', () => {
    // 3 nhóm nhỏ, mỗi nhóm được 1, nhưng toàn trường 9 người tốt chỉ được 1.
    const items = ['A', 'B', 'C'].flatMap((g, i) => [
      person(`${g}1`, 99 - i, { group: g }),
      person(`${g}2`, 80, { group: g }),
      person(`${g}3`, 80, { group: g })
    ])
    const s = suggestRanks(items, 20)
    expect([...s.values()].filter((x) => x.rank === 'EXCELLENT')).toHaveLength(1)
    expect(s.get('A1')?.rank).toBe('EXCELLENT')
    expect(s.get('B1')?.note).toBe('QUOTA')
  })
  it('đếm chỉ tiêu theo mức đã chốt', () => {
    const scopes = quotaScopes(
      [
        { group: 'Giáo viên', rank: 'EXCELLENT' },
        { group: 'Giáo viên', rank: 'GOOD' },
        { group: 'Nhân viên', rank: 'COMPLETED' }
      ],
      20
    )
    expect(scopes[0]).toEqual({
      name: 'Toàn trường',
      size: 3,
      goodOrAbove: 2,
      max: 1,
      excellent: 1
    })
    expect(scopes.map((s) => s.name)).toEqual(['Toàn trường', 'Giáo viên', 'Nhân viên'])
  })
})

describe('ngày làm việc', () => {
  it('bỏ thứ Bảy, Chủ nhật; hết hạn lúc 00:00 ngày kế tiếp', () => {
    // Thứ Hai 14/12/2026 10:00 VN + 5 ngày làm việc = hết Thứ Hai 21/12.
    expect(workingDaysDeadline(new Date('2026-12-14T03:00:00Z'), 5).toISOString()).toBe(
      '2026-12-21T17:00:00.000Z'
    )
    // Thứ Sáu 18/12 23:30 VN (16:30Z) + 1 = hết Thứ Hai 21/12.
    expect(workingDaysDeadline(new Date('2026-12-18T16:30:00Z'), 1).toISOString()).toBe(
      '2026-12-21T17:00:00.000Z'
    )
    // Gửi Chủ nhật 20/12 + 1 = hết Thứ Hai 21/12.
    expect(workingDaysDeadline(new Date('2026-12-20T05:00:00Z'), 1).toISOString()).toBe(
      '2026-12-21T17:00:00.000Z'
    )
  })
})
