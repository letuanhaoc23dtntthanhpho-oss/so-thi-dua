import { z } from 'zod'
import { NOTE_MAX, base64ImageSchema, weekHistoryQuerySchema } from './scoring'
import { dateRangeShape, refineDateRange, withPage } from '../table'
import { ScoringTab } from '../enums'

export const appealCreateSchema = z.object({
  evaluationId: z.string().uuid(),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do').max(NOTE_MAX),
  evidence: base64ImageSchema.optional()
})
export type AppealCreateInput = z.infer<typeof appealCreateSchema>

const appealFilterShape = {
  status: z.enum(['OPEN', 'RESOLVED', 'ALL']).default('OPEN'),
  tab: z.enum(Object.values(ScoringTab) as [ScoringTab, ...ScoringTab[]]).optional(),
  classId: z.string().uuid().optional(),
  ...dateRangeShape,
  q: z.string().trim().max(100).optional(),
  overdue: z.enum(['true']).optional()
}
export const appealListQuerySchema = refineDateRange(withPage(appealFilterShape))
export const appealExportQuerySchema = refineDateRange(z.object(appealFilterShape))
export type AppealListQuery = z.infer<typeof appealListQuerySchema>
export type AppealExportQuery = z.infer<typeof appealExportQuerySchema>
export type AppealListStatus = 'OPEN' | 'RESOLVED' | 'ALL'

export const appealAcceptSchema = z.object({
  newScore: z.number().finite(),
  note: z.string().trim().max(NOTE_MAX).optional()
})
export type AppealAcceptInput = z.infer<typeof appealAcceptSchema>

export const appealRejectSchema = z.object({
  note: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối').max(NOTE_MAX)
})
export type AppealRejectInput = z.infer<typeof appealRejectSchema>

export const resultsQuerySchema = weekHistoryQuerySchema.extend({
  classId: z.string().uuid().optional()
})
export type ResultsQuery = z.infer<typeof resultsQuerySchema>
