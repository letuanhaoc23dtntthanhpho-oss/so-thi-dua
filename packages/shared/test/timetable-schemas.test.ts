import { describe, expect, it } from 'vitest'
import {
  DAY_SESSION_LABEL,
  TIMETABLE_PERIODS,
  dayOfWeekLabel,
  timetableCellSchema,
  timetableSaveSchema
} from '../src/schemas/timetable'

const cell = { dayOfWeek: 2, session: 'MORNING', period: 1, subject: 'Toán' }

describe('timetableCellSchema', () => {
  it('trim và mặc định teacherId null', () => {
    expect(
      timetableCellSchema.parse({ dayOfWeek: 2, session: 'MORNING', period: 5, subject: '  Toán ' })
    ).toEqual({
      dayOfWeek: 2,
      session: 'MORNING',
      period: 5,
      subject: 'Toán',
      teacherId: null
    })
  })
  it('buổi chiều chỉ 4 tiết', () => {
    const r = timetableCellSchema.safeParse({ ...cell, session: 'AFTERNOON', period: 5 })
    expect(r.error?.issues[0]?.message).toBe('Buổi chiều chỉ có 4 tiết')
    expect(r.error?.issues[0]?.path).toEqual(['period'])
    expect(
      timetableCellSchema.safeParse({ ...cell, session: 'AFTERNOON', period: 4 }).success
    ).toBe(true)
  })
  it('từ chối giá trị sai', () => {
    expect(timetableCellSchema.safeParse({ ...cell, dayOfWeek: 1 }).success).toBe(false)
    expect(timetableCellSchema.safeParse({ ...cell, dayOfWeek: 8 }).success).toBe(false)
    expect(timetableCellSchema.safeParse({ ...cell, period: 0 }).success).toBe(false)
    expect(
      timetableCellSchema.safeParse({ ...cell, subject: '  ' }).error?.issues[0]?.message
    ).toBe('Vui lòng nhập môn')
    expect(timetableCellSchema.safeParse({ ...cell, subject: 'x'.repeat(101) }).success).toBe(false)
    expect(timetableCellSchema.safeParse({ ...cell, session: 'EVENING' }).success).toBe(false)
    expect(timetableCellSchema.safeParse({ ...cell, teacherId: 'x' }).success).toBe(false)
  })
})

describe('timetableSaveSchema', () => {
  it('rỗng là hợp lệ', () => {
    expect(timetableSaveSchema.safeParse({ slots: [] }).success).toBe(true)
  })
  it('tối đa 54 ô', () => {
    const slots = Array.from({ length: 55 }, (_, i) => ({
      ...cell,
      dayOfWeek: 2 + (i % 6),
      period: 1 + (i % 5)
    }))
    expect(timetableSaveSchema.safeParse({ slots }).success).toBe(false)
  })
  it('báo ô trùng ở phần tử sau', () => {
    const c = { dayOfWeek: 3, session: 'AFTERNOON', period: 2, subject: 'Lý' }
    const r = timetableSaveSchema.safeParse({ slots: [c, c] })
    expect(r.error?.issues[0]?.message).toBe('Trùng ô Thứ 3 Chiều tiết 2')
    expect(r.error?.issues[0]?.path).toEqual(['slots', 1])
  })
})

describe('hằng số', () => {
  it('nhãn', () => {
    expect(dayOfWeekLabel(7)).toBe('Thứ 7')
    expect(TIMETABLE_PERIODS).toEqual({ MORNING: 5, AFTERNOON: 4 })
    expect(DAY_SESSION_LABEL).toEqual({ MORNING: 'Sáng', AFTERNOON: 'Chiều' })
  })
})
