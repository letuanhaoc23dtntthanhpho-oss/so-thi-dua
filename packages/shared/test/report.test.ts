import { describe, expect, it } from 'vitest'
import { defaultReportWeek, rankClasses } from '../src/report'
import { weeklyReportQuerySchema } from '../src/schemas/reports'

const row = (classId: string, className: string, c: number, a: number, d: number) => ({
  classId,
  className,
  homeroomTeacherName: null,
  classScore: c,
  areaScore: a,
  dormScore: d
})

describe('rankClasses', () => {
  it('đồng hạng 1,1,3 và sắp tên số tự nhiên', () => {
    const r = rankClasses([
      { ...row('a', '10A1', 3, 0, 9), homeroomTeacherName: 'Cô Hoa' },
      row('b', '6A', 7.5, 4.5, 0),
      row('c', '10A2', 0, 0, 2),
      row('d', '11A', 0, 0, 0)
    ])
    expect(r.map((x) => x.classId)).toEqual(['b', 'a', 'c', 'd'])
    expect(r.map((x) => x.rank)).toEqual([1, 1, 3, 4])
    expect(r.map((x) => x.total)).toEqual([12, 12, 2, 0])
  })
  it('mọi lớp 0 điểm đều hạng 1; rỗng', () => {
    expect(
      rankClasses([row('a', '6A', 0, 0, 0), row('b', '6B', 0, 0, 0)]).map((x) => x.rank)
    ).toEqual([1, 1])
    expect(rankClasses([])).toEqual([])
  })
})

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
