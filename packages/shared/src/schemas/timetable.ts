import { z } from 'zod'
import { DaySession } from '../enums'

export const TIMETABLE_PERIODS: Record<DaySession, number> = { MORNING: 5, AFTERNOON: 4 }
export const DAY_SESSION_LABEL: Record<DaySession, string> = { MORNING: 'Sáng', AFTERNOON: 'Chiều' }
export const TIMETABLE_DAYS = [2, 3, 4, 5, 6, 7] as const
export const TIMETABLE_SUBJECT_MAX = 100
export const TIMETABLE_MAX_CELLS = 54

export function dayOfWeekLabel(d: number): string {
  return `Thứ ${d}`
}

export const timetableQuerySchema = z.object({ classId: z.string().uuid().optional() })

export const timetableCellSchema = z
  .object({
    dayOfWeek: z.number().int().min(2).max(7),
    session: z.enum(['MORNING', 'AFTERNOON']),
    period: z.number().int().min(1).max(TIMETABLE_PERIODS.MORNING),
    subject: z.string().trim().min(1, 'Vui lòng nhập môn').max(TIMETABLE_SUBJECT_MAX),
    teacherId: z.string().uuid().nullable().default(null)
  })
  .refine((c) => c.session !== 'AFTERNOON' || c.period <= TIMETABLE_PERIODS.AFTERNOON, {
    message: 'Buổi chiều chỉ có 4 tiết',
    path: ['period']
  })
export type TimetableCellInput = z.infer<typeof timetableCellSchema>

export const timetableSaveSchema = z
  .object({ slots: z.array(timetableCellSchema).max(TIMETABLE_MAX_CELLS) })
  .superRefine((v, ctx) => {
    const seen = new Set<string>()
    v.slots.forEach((c, i) => {
      const key = `${c.dayOfWeek}|${c.session}|${c.period}`
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `Trùng ô ${dayOfWeekLabel(c.dayOfWeek)} ${DAY_SESSION_LABEL[c.session]} tiết ${c.period}`,
          path: ['slots', i]
        })
      }
      seen.add(key)
    })
  })
export type TimetableSaveInput = z.infer<typeof timetableSaveSchema>
