import { describe, expect, it } from 'vitest'
import { buildWeeklyRanking, defaultReportWeek } from '../src/report'
import { weeklyReportQuerySchema } from '../src/schemas/reports'

describe('defaultReportWeek', () => {
  it('tuần trước', () => {
    expect(defaultReportWeek(new Date('2026-12-09T02:00:00Z'))).toBe('2026-11-30')
    expect(defaultReportWeek(new Date('2027-02-01T01:00:00Z'))).toBe('2027-01-25')
  })
})

describe('weeklyReportQuerySchema', () => {
  it('kiểm tra Thứ 2', () => {
    expect(weeklyReportQuerySchema.parse({ weekStart: '2026-12-07' })).toEqual({
      weekStart: '2026-12-07'
    })
    expect(weeklyReportQuerySchema.safeParse({}).success).toBe(false)
    const r = weeklyReportQuerySchema.safeParse({ weekStart: '2026-12-08' })
    expect(r.success).toBe(false)
    if (!r.success)
      expect(r.error.issues[0]!.message).toBe('Tuần phải bắt đầu bằng Thứ 2 (YYYY-MM-DD)')
  })
})

describe('buildWeeklyRanking', () => {
  it('tách nhóm theo khối, hạng thi đấu, lớp không có phiếu vẫn có dòng, bỏ nhóm rỗng', () => {
    const r = buildWeeklyRanking({
      weekStart: '2026-12-07',
      categories: [
        { id: 'k1', name: 'Nội vụ' },
        { id: 'k2', name: 'Nền nếp' }
      ],
      classes: [
        { id: 'a', name: '10A2' },
        { id: 'b', name: '10A1' },
        { id: 'c', name: '6A' },
        { id: 'd', name: '11A' }
      ],
      deductions: new Map([
        ['a', new Map([['k1', 4]])],
        ['b', new Map([['k1', 2]])],
        ['c', new Map([['k2', 0.25]])]
      ])
    })
    expect(r.groups.map((g) => g.key)).toEqual(['THCS', 'THPT'])
    expect(r.groups[1]!.rows.map((x) => [x.rank, x.className, x.total])).toEqual([
      [1, '11A', 0],
      [2, '10A1', 2],
      [3, '10A2', 4]
    ])
    expect(r.groups[0]!.rows[0]!.deductions).toEqual({ k1: 0, k2: 0.25 })
  })
})
