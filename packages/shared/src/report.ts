import { reportWeeks } from './time'
import type { WeeklyRankingDto } from './dto'
import { SCHOOL_LEVEL_LABEL, schoolLevelOf, type SchoolLevel } from './deduction'
import { addDays, vnDayKey, weekStartOf } from './time'

/** Tuần mở sẵn khi vào màn Báo cáo: tuần trước (D-62); không còn chọn được ⇒ tuần hiện tại. */
export function defaultReportWeek(now: Date): string {
  const cur = weekStartOf(vnDayKey(now))
  const prev = addDays(cur, -7)
  return reportWeeks(now).includes(prev) ? prev : cur
}

/** Dựng xếp hạng tuần theo tổng điểm trừ (D-96): nhóm THCS/THPT/Khác, bỏ nhóm rỗng, hạng kiểu thi đấu (1, 1, 3). */
export function buildWeeklyRanking(input: {
  weekStart: string
  categories: { id: string; name: string }[]
  classes: { id: string; name: string }[]
  /** classId → categoryId → điểm trừ. */
  deductions: Map<string, Map<string, number>>
}): WeeklyRankingDto {
  const round = (n: number) => Math.round(n * 100) / 100
  const rows = input.classes.map((c) => {
    const per = input.deductions.get(c.id)
    const deductions: Record<string, number> = {}
    let total = 0
    for (const cat of input.categories) {
      const v = round(per?.get(cat.id) ?? 0)
      deductions[cat.id] = v
      total += v
    }
    return { classId: c.id, className: c.name, deductions, total: round(total) }
  })
  const order: SchoolLevel[] = ['THCS', 'THPT', 'OTHER']
  const groups = order
    .map((key) => {
      const list = rows
        .filter((r) => schoolLevelOf(r.className) === key)
        .sort(
          (a, b) =>
            a.total - b.total || a.className.localeCompare(b.className, 'vi', { numeric: true })
        )
      let rank = 0
      return {
        key,
        label: SCHOOL_LEVEL_LABEL[key],
        rows: list.map((r, i) => {
          if (i === 0 || r.total !== list[i - 1]!.total) rank = i + 1
          return { rank, ...r }
        })
      }
    })
    .filter((g) => g.rows.length > 0)
  return { weekStart: input.weekStart, categories: input.categories, groups }
}
