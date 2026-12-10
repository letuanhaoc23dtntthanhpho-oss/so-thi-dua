import { z } from 'zod'
import { ScoringTab } from '../enums'
import { dateRangeShape, refineDateRange, withPage } from '../table'

export const SCORE_APPEAL_FILTERS = ['NONE', 'OPEN', 'ACCEPTED', 'REJECTED'] as const
export type ScoreAppealFilter = (typeof SCORE_APPEAL_FILTERS)[number]

const scoresShape = {
  ...dateRangeShape,
  tab: z.enum(Object.values(ScoringTab) as [ScoringTab, ...ScoringTab[]]).optional(),
  classId: z.string().uuid().optional(),
  criterionId: z.string().uuid().optional(),
  /** Tên đối tượng: phòng / khu vực / lớp. */
  q: z.string().trim().max(50).optional(),
  /** Tên người chấm (bỏ qua nếu người xem là học sinh). */
  scorer: z.string().trim().max(50).optional(),
  appeal: z.enum(SCORE_APPEAL_FILTERS).optional()
}

export const scoresQuerySchema = refineDateRange(withPage(scoresShape))
export type ScoresQuery = z.infer<typeof scoresQuerySchema>
export const scoresExportQuerySchema = refineDateRange(z.object(scoresShape))
export type ScoresExportQuery = z.infer<typeof scoresExportQuerySchema>
