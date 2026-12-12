import { addDays, vnDayKey, weekStartOf } from '@sotd/shared'

/** `YYYY-MM-DD` → `dd/mm`. */
export function dayMonth(dayKey: string): string {
  const [, m, d] = dayKey.split('-')
  return `${d}/${m}`
}

/** Hai tuần được xem/sửa: tuần này và tuần sau (Thứ 2, giờ VN). */
export function timetableWeeks(now: Date = new Date()): { current: string; next: string } {
  const current = weekStartOf(vnDayKey(now))
  return { current, next: addDays(current, 7) }
}

/** Nhãn ngắn của tuần: `tuần 14/12`. */
export function weekLabel(week: string): string {
  return `tuần ${dayMonth(week)}`
}
