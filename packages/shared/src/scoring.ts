import type { ScoringTab } from './enums'

/** Điểm tối đa của tiêu chí: > 0, ≤ 100, bội số của 0.5 (docs/THIET_KE.md §3.1, CHECK DB `criterion_max`). */
export function isValidMaxScore(n: number): boolean {
  return Number.isFinite(n) && n > 0 && n <= 100 && Number.isInteger(n * 2)
}

export const REMINDER_NAME = 'Nhắc nhở'
export const NO_VIOLATION_NOTE = 'Không vi phạm'
export const AI_NOTE_MAX = 200
/** Người chấm tự sửa dòng của mình trong 24 giờ kể từ `createdAt` (D-34). */
export const EDIT_WINDOW_MS = 86_400_000
export const SCORING_TAB_LABEL: Record<ScoringTab, string> = {
  DORM: 'Kí túc',
  AREA: 'Khu vực',
  CLASS: 'Lớp học'
}

/** Làm tròn về bội số của 0.5. */
export function roundHalf(n: number): number {
  return Math.round(n * 2) / 2
}

/** Điểm hợp lệ: hữu hạn, `0 ≤ score ≤ max`, bội số của 0.5. */
export function isValidScore(score: number, max: number): boolean {
  return Number.isFinite(score) && score >= 0 && score <= max && Number.isInteger(score * 2)
}

export type AiCriterion = { id: string; name: string; maxScore: number }
export type RawAiItem = { criterion_id: string; violated: boolean; score: number; note: string }
export type NormalizedAiItem = {
  criterionId: string
  name: string
  maxScore: number
  score: number
  note: string
}

/** Chuẩn hóa kết quả AI theo thứ tự tiêu chí (docs/THIET_KE.md §5.3): điểm luôn hợp lệ, mọi tiêu chí đều có dòng. */
export function normalizeAiItems(criteria: AiCriterion[], items: RawAiItem[]): NormalizedAiItem[] {
  return criteria.map((c) => {
    const item = items.find((i) => i.criterion_id === c.id)
    const note = (item?.note ?? '').trim().slice(0, AI_NOTE_MAX)
    if (!item || item.violated !== true) {
      return {
        criterionId: c.id,
        name: c.name,
        maxScore: c.maxScore,
        score: c.maxScore,
        note: note || NO_VIOLATION_NOTE
      }
    }
    const rounded = Number.isFinite(item.score) ? roundHalf(item.score) : 0
    const score = Math.max(0, Math.min(c.maxScore, rounded))
    return { criterionId: c.id, name: c.name, maxScore: c.maxScore, score, note }
  })
}
