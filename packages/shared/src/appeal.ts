// Quy tắc đề nghị xem lại (D-47, D-51, D-55, D-56). Thuần, không I/O.
import type { AppealStatus, EvaluationSource, Role } from './enums'
import { AppealSubmitterKind } from './enums'
import { isTeacherRole } from './roles'
import { vnDayKey, weekRangeUtc, weekStartOf } from './time'

export const APPEAL_OVERDUE_MS = 172_800_000

/** Hạn gửi đề nghị = hết tuần chấm của dòng (T2 00:00 giờ VN sau ngày chấm). */
export function appealWindowEnd(scoredAt: Date): Date {
  return weekRangeUtc(weekStartOf(vnDayKey(scoredAt))).to
}

export function isAppealWindowOpen(scoredAt: Date, now: Date): boolean {
  return now.getTime() < appealWindowEnd(scoredAt).getTime()
}

export function isAppealOverdue(a: { status: AppealStatus; createdAt: Date }, now: Date): boolean {
  return a.status === 'OPEN' && now.getTime() - a.createdAt.getTime() > APPEAL_OVERDUE_MS
}

export function appealSubmitterKind(
  actor: { role: Role; homeroomClassIds: string[]; monitorClassId: string | null },
  ownerClassId: string | null
): AppealSubmitterKind | null {
  if (ownerClassId === null) return null
  if (isTeacherRole(actor.role) && actor.homeroomClassIds.includes(ownerClassId)) {
    return AppealSubmitterKind.HOMEROOM
  }
  if (actor.role === 'STUDENT' && actor.monitorClassId === ownerClassId) {
    return AppealSubmitterKind.MONITOR
  }
  return null
}

export const APPEAL_SUBMITTER_LABEL: Record<AppealSubmitterKind, string> = {
  HOMEROOM: 'GVCN',
  MONITOR: 'Lớp trưởng'
}

export type AppealBlock = 'reminder' | 'full_score' | 'pending' | 'reviewed' | 'window_closed'

export function appealBlockOf(
  e: { source: EvaluationSource; score: number; maxScore: number; createdAt: Date },
  latest: { status: AppealStatus } | null,
  now: Date
): AppealBlock | null {
  if (e.source === 'REMINDER') return 'reminder'
  if (e.score >= e.maxScore) return 'full_score'
  if (latest?.status === 'OPEN') return 'pending'
  if (latest) return 'reviewed'
  if (!isAppealWindowOpen(e.createdAt, now)) return 'window_closed'
  return null
}

export const APPEAL_BLOCK_LABEL: Record<AppealBlock, string> = {
  reminder: 'Không gửi đề nghị cho dòng Nhắc nhở',
  full_score: 'Dòng này đạt điểm tối đa',
  pending: 'Dòng này đã có đề nghị đang chờ xem lại',
  reviewed: 'Dòng này đã được xem lại',
  window_closed: 'Đã hết tuần chấm điểm của dòng này, không gửi đề nghị được'
}

export function appealPendingMessage(kind: AppealSubmitterKind, createdAt: Date): string {
  const vn = new Date(createdAt.getTime() + 7 * 3_600_000)
  const hh = String(vn.getUTCHours()).padStart(2, '0')
  const mm = String(vn.getUTCMinutes()).padStart(2, '0')
  return `Dòng này đã có đề nghị, do ${APPEAL_SUBMITTER_LABEL[kind]} gửi lúc ${hh}:${mm}`
}

export const APPEAL_STATUS_LABEL: Record<AppealStatus, string> = {
  OPEN: 'Đang chờ xem lại',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Bị từ chối'
}
