// Quy tắc Ra ngoài (D-35..D-46). Thuần, không I/O.
import { vnMonthsBackCutoff } from './time'

// Cùng giá trị với enum `LeaveStatus` ; khai báo cục bộ để module này không phụ thuộc Prisma.
type LeaveStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'

export const LEAVE_MAX_DURATION_MS = 604_800_000
export const LEAVE_MAX_ADVANCE_MS = 2_592_000_000
export const LEAVE_PAST_TOLERANCE_MS = 3_600_000
export const LEAVE_EARLY_EXIT_MS = 3_600_000
export const LEAVE_OVERDUE_GRACE_MS = 1_800_000
export const GATE_UNDO_MS = 300_000
export const MAX_OPEN_LEAVES = 5
export const LEAVE_RETENTION_MONTHS = 12
export const AD_HOC_DEFAULT_RETURN_MS = 3_600_000

export type LeaveState =
  | 'PENDING'
  | 'REJECTED'
  | 'CANCELLED'
  | 'APPROVED'
  | 'EXPIRED'
  | 'OUT'
  | 'OVERDUE'
  | 'RETURNED'
  | 'RETURNED_LATE'

export type LeaveLike = {
  status: LeaveStatusValue
  isAdHoc: boolean
  plannedOutAt: Date
  plannedReturnAt: Date
  outAt: Date | null
  returnedAt: Date | null
}

export function leaveState(r: LeaveLike, now: Date): LeaveState {
  const ret = r.plannedReturnAt.getTime()
  if (r.returnedAt) return r.returnedAt.getTime() <= ret ? 'RETURNED' : 'RETURNED_LATE'
  if (r.outAt) return now.getTime() <= ret + LEAVE_OVERDUE_GRACE_MS ? 'OUT' : 'OVERDUE'
  if (r.status === 'REJECTED') return 'REJECTED'
  if (r.status === 'CANCELLED') return 'CANCELLED'
  return now.getTime() >= ret ? 'EXPIRED' : r.status
}

export function lateMinutes(plannedReturnAt: Date, at: Date): number {
  return Math.max(0, Math.ceil((at.getTime() - plannedReturnAt.getTime()) / 60_000))
}

export function leaveMinutes(r: LeaveLike, now: Date): number {
  const s = leaveState(r, now)
  if (s === 'RETURNED_LATE') return lateMinutes(r.plannedReturnAt, r.returnedAt as Date)
  if (s === 'OVERDUE') return lateMinutes(r.plannedReturnAt, now)
  return 0
}

export const LEAVE_STATE_LABEL: Record<LeaveState, string> = {
  PENDING: 'Chờ duyệt',
  REJECTED: 'Bị từ chối',
  CANCELLED: 'Đã hủy',
  APPROVED: 'Đã duyệt — chưa ra',
  EXPIRED: 'Hết hạn (không ra)',
  OUT: 'Đang ở ngoài',
  OVERDUE: 'Quá giờ chưa về',
  RETURNED: 'Đã về',
  RETURNED_LATE: 'Về muộn'
}

export function formatLeaveState(state: LeaveState, minutes: number): string {
  if (state === 'RETURNED_LATE') return `Về muộn ${minutes} phút`
  if (state === 'OVERDUE') return `Quá giờ chưa về · ${minutes} phút`
  return LEAVE_STATE_LABEL[state]
}

export function leaveStateText(r: LeaveLike, now: Date): string {
  return formatLeaveState(leaveState(r, now), leaveMinutes(r, now))
}

export type LeaveTimeError = 'return_before_out' | 'out_in_past' | 'out_too_far' | 'too_long'

export const LEAVE_TIME_ERROR_LABEL: Record<LeaveTimeError, string> = {
  return_before_out: 'Giờ về phải sau giờ đi',
  out_in_past: 'Giờ đi không được sớm hơn hiện tại quá 60 phút',
  out_too_far: 'Chỉ xin trước tối đa 30 ngày',
  too_long: 'Mỗi đơn dài tối đa 7 ngày'
}

export function validateLeaveTimes(
  t: { plannedOutAt: Date; plannedReturnAt: Date },
  now: Date
): { ok: true } | { ok: false; reason: LeaveTimeError } {
  const out = t.plannedOutAt.getTime()
  const ret = t.plannedReturnAt.getTime()
  const n = now.getTime()
  if (ret <= out) return { ok: false, reason: 'return_before_out' }
  if (out < n - LEAVE_PAST_TOLERANCE_MS) return { ok: false, reason: 'out_in_past' }
  if (out > n + LEAVE_MAX_ADVANCE_MS) return { ok: false, reason: 'out_too_far' }
  if (ret - out > LEAVE_MAX_DURATION_MS) return { ok: false, reason: 'too_long' }
  return { ok: true }
}

export function canConfirmOut(
  r: LeaveLike,
  now: Date
):
  { ok: true } | { ok: false; code: 'leave_not_approved' | 'leave_not_started' | 'leave_expired' } {
  if (r.status !== 'APPROVED' || r.outAt !== null) return { ok: false, code: 'leave_not_approved' }
  if (now.getTime() < r.plannedOutAt.getTime() - LEAVE_EARLY_EXIT_MS)
    return { ok: false, code: 'leave_not_started' }
  if (now.getTime() >= r.plannedReturnAt.getTime()) return { ok: false, code: 'leave_expired' }
  return { ok: true }
}

export function isUndoAllowed(pressedAt: Date, now: Date): boolean {
  return now.getTime() - pressedAt.getTime() <= GATE_UNDO_MS
}

export function isLeaveOpen(r: LeaveLike, now: Date): boolean {
  const s = leaveState(r, now)
  return s === 'PENDING' || s === 'APPROVED'
}

type Listed = LeaveLike & { createdAt: Date }

const RANK: Partial<Record<LeaveState, number>> = { OVERDUE: 0, OUT: 1, PENDING: 2, APPROVED: 3 }

export function compareLeaveForList(a: Listed, b: Listed, now: Date): number {
  const sa = leaveState(a, now)
  const sb = leaveState(b, now)
  const ra = RANK[sa] ?? 4
  const rb = RANK[sb] ?? 4
  if (ra !== rb) return ra - rb
  if (ra <= 1) return a.plannedReturnAt.getTime() - b.plannedReturnAt.getTime()
  if (ra <= 3) return a.plannedOutAt.getTime() - b.plannedOutAt.getTime()
  return b.createdAt.getTime() - a.createdAt.getTime()
}

export function leaveRetentionCutoff(now: Date): Date {
  return vnMonthsBackCutoff(now, LEAVE_RETENTION_MONTHS)
}
