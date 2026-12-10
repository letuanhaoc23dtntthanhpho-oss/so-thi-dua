import { z } from 'zod'
import { isDayKey } from '../time'
import { withPage } from '../table'
import { NOTE_MAX } from './scoring'

export const LEAVE_RANGE_MAX_DAYS = 92

const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s))
const dayKey = z.string().refine(isDayKey, 'Ngày không hợp lệ')

export const leaveCreateSchema = z.object({
  studentId: z.string().uuid().optional(),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do').max(NOTE_MAX),
  plannedOutAt: isoDate,
  plannedReturnAt: isoDate
})
export type LeaveCreateInput = z.infer<typeof leaveCreateSchema>
export type LeaveCreateBody = z.input<typeof leaveCreateSchema>

export const leaveApproveSchema = z.object({
  note: z.string().trim().max(NOTE_MAX).optional()
})
export type LeaveApproveInput = z.infer<typeof leaveApproveSchema>

export const leaveRejectSchema = z.object({
  note: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối').max(NOTE_MAX)
})
export type LeaveRejectInput = z.infer<typeof leaveRejectSchema>

export type LeaveListView = 'mine' | 'created' | 'class' | 'all'
export type LeaveListState = 'ALL' | 'PENDING' | 'APPROVED' | 'OUTSIDE' | 'FINISHED'

const leaveListShape = {
  state: z.enum(['ALL', 'PENDING', 'APPROVED', 'OUTSIDE', 'FINISHED']).default('ALL'),
  classId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
  from: dayKey.optional(),
  to: dayKey.optional()
}

function refineLeaveRange<S extends z.ZodType<{ from?: string; to?: string }>>(schema: S) {
  return schema.refine(
    (q) => {
      if (!q.from || !q.to) return true
      const days =
        (Date.parse(`${q.to}T00:00:00Z`) - Date.parse(`${q.from}T00:00:00Z`)) / 86_400_000 + 1
      return days >= 1 && days <= LEAVE_RANGE_MAX_DAYS
    },
    { message: 'Khoảng ngày không hợp lệ (tối đa 92 ngày)', path: ['to'] }
  )
}

export const leaveListQuerySchema = refineLeaveRange(
  withPage({ view: z.enum(['mine', 'created', 'class', 'all']), ...leaveListShape })
)

/** Xuất Excel: chỉ view lớp/toàn trường, không phân trang. */
export const leaveExportQuerySchema = refineLeaveRange(
  z.object({ view: z.enum(['class', 'all']), ...leaveListShape })
)
export type LeaveExportQuery = z.infer<typeof leaveExportQuerySchema>
export type LeaveListQuery = z.infer<typeof leaveListQuerySchema>

export const leaveSearchQuerySchema = z.object({
  q: z.string().max(100).optional()
})
export type LeaveSearchQuery = z.infer<typeof leaveSearchQuerySchema>

export const leaveReturnSchema = z.object({ at: isoDate.optional() })
export type LeaveReturnInput = z.infer<typeof leaveReturnSchema>
export type LeaveReturnBody = z.input<typeof leaveReturnSchema>

export const leaveUndoSchema = z.object({ step: z.enum(['out', 'return']) })
export type LeaveUndoInput = z.infer<typeof leaveUndoSchema>

export const adHocLeaveSchema = z.object({
  studentId: z.string().uuid(),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do').max(NOTE_MAX),
  plannedReturnAt: isoDate
})
export type AdHocLeaveInput = z.infer<typeof adHocLeaveSchema>
export type AdHocLeaveBody = z.input<typeof adHocLeaveSchema>
