import { reportWeeks } from './time'
import type { ClassReportRowDto } from './dto'
import { addDays, vnDayKey, weekStartOf } from './time'

export type ClassScoreInput = Omit<ClassReportRowDto, 'rank' | 'total'>

/** Xếp hạng lớp theo tổng điểm giảm dần; đồng điểm theo tên lớp; hạng kiểu thi đấu (1, 1, 3). */
export function rankClasses(rows: ClassScoreInput[]): ClassReportRowDto[] {
  const withTotal = rows.map((r) => ({ ...r, total: r.classScore + r.areaScore + r.dormScore }))
  withTotal.sort(
    (a, b) => b.total - a.total || a.className.localeCompare(b.className, 'vi', { numeric: true })
  )
  let rank = 0
  return withTotal.map((r, i) => {
    if (i === 0 || r.total !== withTotal[i - 1]!.total) rank = i + 1
    return { ...r, rank }
  })
}

/** Tuần mở sẵn khi vào màn Báo cáo: tuần trước (D-62); không còn chọn được ⇒ tuần hiện tại. */
export function defaultReportWeek(now: Date): string {
  const cur = weekStartOf(vnDayKey(now))
  const prev = addDays(cur, -7)
  return reportWeeks(now).includes(prev) ? prev : cur
}
