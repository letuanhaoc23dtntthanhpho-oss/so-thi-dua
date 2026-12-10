/** Giờ nghiệp vụ cố định UTC+7 (Việt Nam không có giờ mùa hè). */
const VN_OFFSET_MS = 7 * 3_600_000
const DAY_MS = 86_400_000
const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Ngày `YYYY-MM-DD` theo giờ VN của một thời điểm. */
export function vnDayKey(d: Date): string {
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10)
}

/** Mốc UTC (ms) của 00:00 giờ VN ngày `dayKey`. */
function vnMidnightMs(dayKey: string): number {
  return Date.parse(`${dayKey}T00:00:00.000Z`) - VN_OFFSET_MS
}

/** Thứ 2 của tuần chứa ngày `dayKey` (`YYYY-MM-DD`). */
export function weekStartOf(dayKey: string): string {
  const t = Date.parse(`${dayKey}T00:00:00.000Z`)
  const dow = new Date(t).getUTCDay() // 0 = CN
  const back = (dow + 6) % 7
  return new Date(t - back * DAY_MS).toISOString().slice(0, 10)
}

/** `[T2 00:00 VN, T2 sau 00:00 VN)` dưới dạng UTC. */
export function weekRangeUtc(weekStart: string): { from: Date; to: Date } {
  const from = vnMidnightMs(weekStart)
  return { from: new Date(from), to: new Date(from + 7 * DAY_MS) }
}

/** `[00:00 VN, 00:00 VN hôm sau)` dưới dạng UTC. */
export function vnDayRangeUtc(dayKey: string): { from: Date; to: Date } {
  const from = vnMidnightMs(dayKey)
  return { from: new Date(from), to: new Date(from + DAY_MS) }
}

/** Đúng dạng `YYYY-MM-DD`, là ngày có thật và là Thứ 2. */
export function isWeekStart(s: string): boolean {
  const m = DAY_KEY_RE.exec(s)
  if (!m) return false
  const t = Date.parse(`${s}T00:00:00.000Z`)
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s) return false
  return weekStartOf(s) === s
}

/** Cộng `days` ngày vào `dayKey` (`YYYY-MM-DD`). */
export function addDays(dayKey: string, days: number): string {
  return new Date(Date.parse(`${dayKey}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/** `YYYY-MM-DD` → `DD/MM/YYYY`. */
export function dayKeyText(dayKey: string): string {
  const [y, m, d] = dayKey.split('-')
  return `${d}/${m}/${y}`
}

/** `HH:mm DD/MM/YYYY` theo giờ VN. */
export function vnDateTimeText(d: Date): string {
  const iso = new Date(d.getTime() + VN_OFFSET_MS).toISOString()
  return `${iso.slice(11, 16)} ${dayKeyText(iso.slice(0, 10))}`
}

/** 00:00 VN của ngày VN của `now` lùi `months` tháng (ngày vượt cuối tháng ⇒ ngày cuối tháng), dạng UTC. */
export function vnMonthsBackCutoff(now: Date, months: number): Date {
  const [y, m, d] = vnDayKey(now).split('-').map(Number) as [number, number, number]
  const idx = y * 12 + (m - 1) - months
  const ty = Math.floor(idx / 12)
  const tm = idx - ty * 12 // 0-based
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate()
  const key = `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`
  return new Date(vnMidnightMs(key))
}

/** Thứ 2 của mọi tuần T2–CN có ít nhất 1 ngày thuộc tháng VN của `now`, tăng dần. */
export function weeksOfMonth(now: Date): string[] {
  const today = vnDayKey(now)
  const first = `${today.slice(0, 7)}-01`
  const [y, m] = today.split('-').map(Number) as [number, number]
  const nextFirst = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  const last = addDays(nextFirst, -1)
  const weeks: string[] = []
  for (let w = weekStartOf(first); w <= last; w = addDays(w, 7)) weeks.push(w)
  return weeks
}

/** Tuần chọn được trong Báo cáo: tuần trước + các tuần giao tháng hiện tại, bỏ tuần chưa bắt đầu (D-58). */
export function reportWeeks(now: Date): string[] {
  const cur = weekStartOf(vnDayKey(now))
  const set = new Set([addDays(cur, -7), ...weeksOfMonth(now)])
  return [...set].filter((w) => w <= cur).sort()
}

/** Mốc xóa điểm: 00:00 VN Thứ 2 của tuần sớm nhất còn chọn được (D-58). */
export function retentionCutoff(now: Date): Date {
  return weekRangeUtc(reportWeeks(now)[0]!).from
}

/** Đúng dạng `YYYY-MM-DD` và là ngày có thật. */
export function isDayKey(s: string): boolean {
  if (!DAY_KEY_RE.test(s)) return false
  const t = Date.parse(`${s}T00:00:00.000Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s
}
