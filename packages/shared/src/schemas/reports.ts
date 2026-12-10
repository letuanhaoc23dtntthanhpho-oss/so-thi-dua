import { z } from 'zod'
import { isWeekStart } from '../time'

export const weeklyReportQuerySchema = z.object({
  weekStart: z
    .string()
    .refine(isWeekStart, { message: 'Tuần phải bắt đầu bằng Thứ 2 (YYYY-MM-DD)' })
})
export type WeeklyReportQuery = z.infer<typeof weeklyReportQuerySchema>
