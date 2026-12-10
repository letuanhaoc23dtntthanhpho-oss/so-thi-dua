import { describe, expect, it } from 'vitest'
import {
  addDays,
  isDayKey,
  dayKeyText,
  isWeekStart,
  reportWeeks,
  retentionCutoff,
  vnDateTimeText,
  vnDayKey,
  vnDayRangeUtc,
  vnMonthsBackCutoff,
  weekRangeUtc,
  weekStartOf,
  weeksOfMonth
} from '../src/time'

describe('vnMonthsBackCutoff', () => {
  const f = (iso: string, m: number) => vnMonthsBackCutoff(new Date(iso), m).toISOString()
  it('goes back whole months at 00:00 VN', () => {
    expect(f('2026-12-09T02:00:00Z', 3)).toBe('2026-09-08T17:00:00.000Z')
    expect(f('2026-12-08T17:30:00Z', 1)).toBe('2026-11-08T17:00:00.000Z')
    expect(f('2026-12-09T02:00:00Z', 0)).toBe('2026-12-08T17:00:00.000Z')
  })
  it('clamps to last day of month', () => {
    expect(f('2026-05-31T05:00:00Z', 3)).toBe('2026-02-27T17:00:00.000Z')
  })
})

describe('time (giờ VN)', () => {
  it('23:30 CN giờ VN thuộc tuần cũ; 00:10 T2 giờ VN thuộc tuần mới', () => {
    expect(vnDayKey(new Date('2026-12-13T16:30:00Z'))).toBe('2026-12-13')
    expect(weekStartOf(vnDayKey(new Date('2026-12-13T16:30:00Z')))).toBe('2026-12-07')
    expect(vnDayKey(new Date('2026-12-13T17:10:00Z'))).toBe('2026-12-14')
    expect(weekStartOf(vnDayKey(new Date('2026-12-13T17:10:00Z')))).toBe('2026-12-14')
  })
  it('vnDayKey đổi ngày đúng 17:00Z', () => {
    expect(vnDayKey(new Date('2026-12-09T16:59:59Z'))).toBe('2026-12-09')
    expect(vnDayKey(new Date('2026-12-09T17:00:00Z'))).toBe('2026-12-10')
  })
  it('weekStartOf qua năm và chính Thứ 2', () => {
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28')
    expect(weekStartOf('2026-12-07')).toBe('2026-12-07')
  })
  it('weekRangeUtc / vnDayRangeUtc', () => {
    expect(weekRangeUtc('2026-12-07')).toEqual({
      from: new Date('2026-12-06T17:00:00.000Z'),
      to: new Date('2026-12-13T17:00:00.000Z')
    })
    expect(vnDayRangeUtc('2026-12-09')).toEqual({
      from: new Date('2026-12-08T17:00:00.000Z'),
      to: new Date('2026-12-09T17:00:00.000Z')
    })
  })
  it.each([
    ['2026-12-07', true],
    ['2026-12-08', false],
    ['2026-02-30', false],
    ['7/12/2026', false],
    ['', false]
  ])('isWeekStart(%s) = %s', (s, ok) => expect(isWeekStart(s)).toBe(ok))
})

const at = (iso: string) => new Date(iso)

describe('addDays / text', () => {
  it('cộng ngày và định dạng', () => {
    expect(addDays('2026-12-28', 6)).toBe('2027-01-03')
    expect(addDays('2026-12-07', -7)).toBe('2026-11-30')
    expect(dayKeyText('2026-12-07')).toBe('07/12/2026')
    expect(vnDateTimeText(at('2026-12-08T13:15:00Z'))).toBe('20:15 08/12/2026')
    expect(vnDateTimeText(at('2026-12-06T17:00:00Z'))).toBe('00:00 07/12/2026')
  })
})

describe('weeksOfMonth', () => {
  const dec = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']
  it('các tuần giao tháng VN', () => {
    expect(weeksOfMonth(at('2026-12-09T02:00:00Z'))).toEqual(dec)
    expect(weeksOfMonth(at('2026-11-30T16:59:59Z'))).toEqual([
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30'
    ])
    expect(weeksOfMonth(at('2026-11-30T17:00:00Z'))).toEqual(dec)
    expect(weeksOfMonth(at('2027-02-10T02:00:00Z'))).toEqual([
      '2027-02-01',
      '2027-02-08',
      '2027-02-15',
      '2027-02-22'
    ])
  })
})

describe('reportWeeks / retentionCutoff', () => {
  it('reportWeeks', () => {
    expect(reportWeeks(at('2026-12-09T02:00:00Z'))).toEqual(['2026-11-30', '2026-12-07'])
    expect(reportWeeks(at('2026-12-02T02:00:00Z'))).toEqual(['2026-11-23', '2026-11-30'])
    expect(reportWeeks(at('2026-12-31T02:00:00Z'))).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28'
    ])
    expect(reportWeeks(at('2027-01-01T02:00:00Z'))).toEqual(['2026-12-21', '2026-12-28'])
    expect(reportWeeks(at('2027-02-01T01:00:00Z'))).toEqual(['2027-01-25', '2027-02-01'])
  })
  it('retentionCutoff', () => {
    expect(retentionCutoff(at('2026-12-15T02:00:00Z'))).toEqual(at('2026-11-29T17:00:00.000Z'))
    expect(retentionCutoff(at('2027-02-01T01:00:00Z'))).toEqual(at('2027-01-24T17:00:00.000Z'))
    expect(retentionCutoff(at('2027-01-01T02:00:00Z'))).toEqual(at('2026-12-20T17:00:00.000Z'))
  })
  it('bất biến: cutoff = đầu tuần sớm nhất và cách now >= 7 ngày', () => {
    const end = at('2028-01-01T00:00:00Z').getTime()
    for (let t = at('2026-01-01T00:00:00Z').getTime(); t < end; t += 3 * 3_600_000) {
      const now = new Date(t)
      const weeks = reportWeeks(now)
      const cur = weekStartOf(vnDayKey(now))
      expect(retentionCutoff(now).getTime()).toBe(weekRangeUtc(weeks[0]!).from.getTime())
      expect(retentionCutoff(now).getTime()).toBeLessThanOrEqual(t - 7 * 86_400_000)
      expect(weeks).toContain(cur)
      expect(weeks).toContain(addDays(cur, -7))
      expect(weeks[weeks.length - 1]).toBe(cur)
    }
  })
})

describe('isDayKey', () => {
  it('đúng định dạng và ngày có thật', () => {
    expect(isDayKey('2026-12-09')).toBe(true)
    for (const s of ['2026-02-30', '2026-13-01', '2026-1-01', '']) expect(isDayKey(s)).toBe(false)
  })
})
