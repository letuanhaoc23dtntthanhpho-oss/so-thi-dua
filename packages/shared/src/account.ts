import { vnMonthsBackCutoff } from './time'

/** Số lần bị từ chối được gửi duyệt lại ngay. */
export const RESUBMIT_FREE_LIMIT = 3
/** Thời gian chờ giữa hai lần gửi duyệt lại khi đã bị từ chối từ 3 lần (10 phút). */
export const RESUBMIT_COOLDOWN_MS = 600_000

export function normalizeEmail(s: string): string {
  return s.trim().toLowerCase()
}

export function canResubmit(
  s: { rejectCount: number; lastRejectedAt: Date | null },
  now: Date
): { allowed: boolean; retryAt?: Date } {
  if (s.rejectCount < RESUBMIT_FREE_LIMIT || s.lastRejectedAt === null) return { allowed: true }
  const retryAt = new Date(s.lastRejectedAt.getTime() + RESUBMIT_COOLDOWN_MS)
  if (now.getTime() >= retryAt.getTime()) return { allowed: true }
  return { allowed: false, retryAt }
}

/** Tài khoản đã xóa được xóa hẳn sau số tháng này (D-72). */
export const DELETED_ACCOUNT_RETENTION_MONTHS = 12

/** Tài khoản có `deletedAt` trước mốc này bị xóa hẳn: 00:00 VN cùng ngày lịch VN lùi 12 tháng. */
export function deletedAccountPurgeCutoff(now: Date): Date {
  return vnMonthsBackCutoff(now, DELETED_ACCOUNT_RETENTION_MONTHS)
}
