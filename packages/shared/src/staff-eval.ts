// Đánh giá cán bộ quản lý, giáo viên, nhân viên (D-125): công thức thuần, không I/O.

/** STAFF: (a+b+c)/3; MANAGER (Hiệu trưởng, Phó hiệu trưởng): (a+b+c+d+đ+e)/6. */
export type StaffEvalFormula = 'STAFF' | 'MANAGER'

export const STAFF_EVAL_RANKS = ['EXCELLENT', 'GOOD', 'COMPLETED', 'FAILED'] as const
export type StaffEvalRank = (typeof STAFF_EVAL_RANKS)[number]
export const STAFF_EVAL_RANK_LABEL: Record<StaffEvalRank, string> = {
  EXCELLENT: 'Hoàn thành xuất sắc nhiệm vụ',
  GOOD: 'Hoàn thành tốt nhiệm vụ',
  COMPLETED: 'Hoàn thành nhiệm vụ',
  FAILED: 'Không hoàn thành nhiệm vụ'
}

export const COMMON_MAX = 30
export const WORK_MAX = 70

export type LevelQuantities = { l100: number; l75: number; l50: number; l25: number }
export type StaffEvalTaskInput = {
  coefficient: number
  assigned: number
  done: number
  quality: LevelQuantities
  progress: LevelQuantities
}
export type TaskRatios = { a: number; b: number; c: number }
/** d, đ, e theo thứ tự Điều 4 khoản 2 của Quy định. */
export type ManagerRatios = { d: number; org: number; unity: number }

/** Làm tròn 2 số, nửa thì lên. Bỏ sai số của số thực trước (90,545 có thể được lưu là 90,54499…). */
export function round2(n: number): number {
  return Math.round(Number((n * 100).toPrecision(12))) / 100
}

const weighted = (q: LevelQuantities) => q.l100 + 0.75 * q.l75 + 0.5 * q.l50 + 0.25 * q.l25

/** Tỷ lệ % số lượng, chất lượng, tiến độ theo sản phẩm quy đổi (chưa làm tròn). `null`: chưa được giao việc. */
export function taskRatios(tasks: readonly StaffEvalTaskInput[]): TaskRatios | null {
  let assigned = 0
  let done = 0
  let quality = 0
  let progress = 0
  for (const t of tasks) {
    assigned += t.assigned * t.coefficient
    done += t.done * t.coefficient
    quality += weighted(t.quality) * t.coefficient
    progress += weighted(t.progress) * t.coefficient
  }
  if (assigned <= 0) return null
  const pct = (x: number) => Math.min(100, (x / assigned) * 100)
  return { a: pct(done), b: pct(quality), c: pct(progress) }
}

/** Điểm tiêu chí 2 (tối đa 70), làm tròn 2 số. */
export function workScore(r: TaskRatios, m?: ManagerRatios): number {
  const parts = m ? [r.a, r.b, r.c, m.d, m.org, m.unity] : [r.a, r.b, r.c]
  return round2((parts.reduce((s, x) => s + x, 0) / parts.length) * (WORK_MAX / 100))
}

export function staffEvalRank(total: number, forcedFail = false): StaffEvalRank {
  if (forcedFail || total < 50) return 'FAILED'
  if (total < 70) return 'COMPLETED'
  return total < 90 ? 'GOOD' : 'EXCELLENT'
}

/**
 * d) kết quả lĩnh vực phụ trách: 100% khi mọi người thuộc quyền đạt từ 50 điểm, ngược lại 50%.
 * `null` trong danh sách = chưa duyệt ⇒ chưa tính được. Không có ai thuộc quyền ⇒ 100%.
 */
export function managedResultPct(totals: readonly (number | null)[]): number | null {
  if (totals.some((t) => t !== null && t < 50)) return 50
  return totals.some((t) => t === null) ? null : 100
}

/** Số lượng gợi ý mỗi tháng: sản phẩm năm chia 9 tháng, làm tròn (cách trường dùng trong file mẫu). */
export function suggestedMonthly(annual: number): number {
  return Math.round(annual / 9)
}

/** Hạn "trước ngày `day` của tháng kế tiếp": thời điểm 00:00 giờ VN của ngày đó. */
export function nextMonthDeadline(month: string, day: number): Date {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m, day) - 7 * 3_600_000)
}

/** Tháng `YYYY-MM` theo giờ VN. */
export function vnMonthKey(d: Date): string {
  return new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 7)
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
