import { isQuarter } from './deduction'

export { isValidMaxScore } from './deduction'

export const REMINDER_NAME = 'Nhắc nhở'
export const NO_VIOLATION_NOTE = 'Không vi phạm'
/** Người chấm tự sửa dòng của mình trong 24 giờ kể từ `createdAt`. */
export const EDIT_WINDOW_MS = 86_400_000

/** Làm tròn về bội số của 0,25. */
export function roundQuarter(n: number): number {
  return Math.round(n * 4) / 4
}

/** Điểm hợp lệ: hữu hạn, `0 ≤ score ≤ max`, bội số của 0,25. */
export function isValidScore(score: number, max: number): boolean {
  return isQuarter(score) && score >= 0 && score <= max
}
