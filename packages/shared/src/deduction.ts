// Phép tính điểm theo mức trừ (D-92..D-96). Thuần, không I/O.

export type LevelSnapshot = {
  levelId: string
  code: string | null
  description: string
  points: number
  unit: string | null
  quantity: number
}
export type EvaluationDetails = {
  levels: LevelSnapshot[]
  extra: { points: number; reason: string } | null
  /** Dấu vết điều chỉnh qua đề nghị xem lại: điểm đặt tay, không tính từ mức trừ. */
  adjustment?: { newScore: number; appealId: string }
}

export const EMPTY_DETAILS: EvaluationDetails = { levels: [], extra: null }

/** Hữu hạn và là bội số của 0,25. */
export function isQuarter(n: number): boolean {
  return Number.isFinite(n) && Number.isInteger(n * 4)
}

/** Điểm tối đa của tiêu chí: > 0, ≤ 100, bội số 0,25 (CHECK DB `criterion_max`). */
export function isValidMaxScore(n: number): boolean {
  return isQuarter(n) && n > 0 && n <= 100
}

/** Điểm trừ của một mức: > 0, ≤ 100, bội số 0,25 (CHECK DB `deduction_points`). */
export function isValidLevelPoints(n: number): boolean {
  return isQuarter(n) && n > 0 && n <= 100
}

/** Tổng trừ thô = Σ points×quantity + phát sinh (chưa chặn theo điểm tối đa). */
export function rawDeduction(d: EvaluationDetails): number {
  let sum = 0
  for (const l of d.levels) sum += l.points * l.quantity
  if (d.extra) sum += d.extra.points
  return sum
}

/** Điểm tiêu chí = max(0, max − trừ); `deduction` là phần thực trừ = min(max, trừ thô). */
export function criterionScore(
  maxScore: number,
  d: EvaluationDetails
): { score: number; deduction: number } {
  const raw = rawDeduction(d)
  const deduction = Math.min(maxScore, raw)
  return { score: maxScore - deduction, deduction }
}

export type SchoolLevel = 'THCS' | 'THPT' | 'OTHER'

/** Khối theo số đầu tên lớp: 6–9 ⇒ THCS, 10–12 ⇒ THPT, còn lại ⇒ OTHER (D-96). */
export function schoolLevelOf(className: string): SchoolLevel {
  const m = /^\s*(\d+)/.exec(className)
  if (!m) return 'OTHER'
  const g = Number(m[1])
  if (g >= 6 && g <= 9) return 'THCS'
  if (g >= 10 && g <= 12) return 'THPT'
  return 'OTHER'
}

export const SCHOOL_LEVEL_LABEL: Record<SchoolLevel, string> = {
  THCS: 'THCS (khối 6–9)',
  THPT: 'THPT (khối 10–12)',
  OTHER: 'Khác'
}
