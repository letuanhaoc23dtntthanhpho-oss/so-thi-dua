import { z } from 'zod'
import { DaySession } from '../enums'

export const TIMETABLE_PERIODS: Record<DaySession, number> = { MORNING: 5, AFTERNOON: 5 }
export const DAY_SESSION_LABEL: Record<DaySession, string> = { MORNING: 'Sáng', AFTERNOON: 'Chiều' }
export const TIMETABLE_DAYS = [2, 3, 4, 5, 6, 7] as const
export const TIMETABLE_SUBJECT_MAX = 100
export const TIMETABLE_MAX_CELLS = 60
export const TIMETABLE_MAX_SCHOOL_CLASSES = 200

export function dayOfWeekLabel(d: number): string {
  return `Thứ ${d}`
}

/** `YYYY-MM-DD` (Thứ 2). Máy chủ trả 400 `invalid_week` nếu không phải tuần này/tuần sau. */
export const timetableWeekSchema = z.string().max(10)

export const timetableQuerySchema = z.object({
  classId: z.string().uuid().optional(),
  week: timetableWeekSchema.optional()
})
export const timetableSchoolQuerySchema = z.object({ week: timetableWeekSchema.optional() })

export const timetableCellSchema = z.object({
  dayOfWeek: z.number().int().min(2).max(7),
  session: z.enum(['MORNING', 'AFTERNOON']),
  period: z.number().int().min(1).max(TIMETABLE_PERIODS.MORNING),
  subject: z.string().trim().min(1, 'Vui lòng nhập môn').max(TIMETABLE_SUBJECT_MAX),
  teacherId: z.string().uuid().nullable().default(null)
})
export type TimetableCellInput = z.infer<typeof timetableCellSchema>

const slotsSchema = z
  .array(timetableCellSchema)
  .max(TIMETABLE_MAX_CELLS)
  .superRefine((slots, ctx) => {
    const seen = new Set<string>()
    slots.forEach((c, i) => {
      const key = `${c.dayOfWeek}|${c.session}|${c.period}`
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `Trùng ô ${dayOfWeekLabel(c.dayOfWeek)} ${DAY_SESSION_LABEL[c.session]} tiết ${c.period}`,
          path: [i]
        })
      }
      seen.add(key)
    })
  })

/** Phần chung: danh sách ô của một lớp. */
export const timetableSaveSchema = z.object({ slots: slotsSchema })
export type TimetableSaveInput = z.infer<typeof timetableSaveSchema>

/** `PUT /timetable/classes/:classId`. */
export const timetableClassSaveSchema = z.object({
  week: timetableWeekSchema,
  baseVersion: z.string().min(1).max(100),
  slots: slotsSchema
})
export type TimetableClassSaveInput = z.infer<typeof timetableClassSaveSchema>

/** `PUT /timetable/school`: chỉ gửi các lớp đã đổi. */
export const timetableSchoolSaveSchema = z.object({
  week: timetableWeekSchema,
  baseVersion: z.string().min(1).max(100),
  classes: z
    .array(z.object({ classId: z.string().uuid(), slots: slotsSchema }))
    .max(TIMETABLE_MAX_SCHOOL_CLASSES)
    .superRefine((cs, ctx) => {
      const seen = new Set<string>()
      cs.forEach((c, i) => {
        if (seen.has(c.classId)) {
          ctx.addIssue({ code: 'custom', message: 'Trùng lớp', path: [i, 'classId'] })
        }
        seen.add(c.classId)
      })
    })
})
export type TimetableSchoolSaveInput = z.infer<typeof timetableSchoolSaveSchema>
