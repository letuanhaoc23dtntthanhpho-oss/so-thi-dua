// Lưới Lịch (9 hàng × 6 cột) thuần: đọc vùng dán từ bảng tính, đọc ô `Môn - <GV>`, lưới ⇄ danh sách ô.
import { normalizeEmail } from './account'
import type { TimetableSlotDto } from './dto'
import type { DaySession } from './enums'
import {
  TIMETABLE_DAYS,
  TIMETABLE_PERIODS,
  TIMETABLE_SUBJECT_MAX,
  DAY_SESSION_LABEL,
  dayOfWeekLabel,
  type TimetableCellInput
} from './schemas/timetable'
import { foldVi } from './text'

export const TIMETABLE_GRID_ROWS: readonly { session: DaySession; period: number }[] = [
  ...Array.from({ length: TIMETABLE_PERIODS.MORNING }, (_, i) => ({
    session: 'MORNING' as const,
    period: i + 1
  })),
  ...Array.from({ length: TIMETABLE_PERIODS.AFTERNOON }, (_, i) => ({
    session: 'AFTERNOON' as const,
    period: i + 1
  }))
]
export const TIMETABLE_GRID_COLS = TIMETABLE_DAYS

export type TimetableGrid = string[][]
export type TimetableTeacherRef = { id: string; fullName: string; email: string }

export function emptyTimetableGrid(): TimetableGrid {
  return TIMETABLE_GRID_ROWS.map(() => TIMETABLE_GRID_COLS.map(() => ''))
}

export function gridCellLabel(row: number, col: number): string {
  const r = TIMETABLE_GRID_ROWS[row]
  const d = TIMETABLE_GRID_COLS[col]
  if (!r || d === undefined) return ''
  return `${dayOfWeekLabel(d)} ${DAY_SESSION_LABEL[r.session]} tiết ${r.period}`
}

function cleanCell(s: string): string {
  return s
    .replace(/\r?\n|\r/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Đọc văn bản clipboard của Excel/Google Sheets thành bảng; hàng ngắn không đệm. */
export function parseClipboardTable(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let i = 0
  const n = text.length
  for (;;) {
    let cell = ''
    if (text[i] === '"') {
      i++
      for (;;) {
        if (i >= n) break
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            cell += '"'
            i += 2
            continue
          }
          i++
          break
        }
        cell += text[i]
        i++
      }
      // phần lẻ sau dấu đóng (không chuẩn) tới tab/xuống dòng được nối vào ô
      while (
        i < n &&
        text[i] !== '\t' &&
        text[i] !== '\n' &&
        !(text[i] === '\r' && text[i + 1] === '\n')
      ) {
        cell += text[i]
        i++
      }
    } else {
      while (
        i < n &&
        text[i] !== '\t' &&
        text[i] !== '\n' &&
        !(text[i] === '\r' && text[i + 1] === '\n')
      ) {
        cell += text[i]
        i++
      }
    }
    row.push(cleanCell(cell))
    if (i >= n) {
      rows.push(row)
      break
    }
    if (text[i] === '\t') {
      i++
      continue
    }
    i += text[i] === '\r' ? 2 : 1
    rows.push(row)
    row = []
  }
  const last = rows[rows.length - 1]
  if (last && last.length === 1 && last[0] === '') rows.pop()
  return rows
}

export function pasteIntoGrid(
  grid: TimetableGrid,
  at: { row: number; col: number },
  table: string[][]
): { grid: TimetableGrid; ignored: number } {
  const next = grid.map((r) => [...r])
  let ignored = 0
  table.forEach((tr, i) => {
    tr.forEach((v, j) => {
      const r = at.row + i
      const c = at.col + j
      const target = next[r]
      if (!target || c < 0 || c >= target.length) {
        ignored++
        return
      }
      target[c] = v
    })
  })
  return { grid: next, ignored }
}

export function formatCellText(v: { subject: string; teacherLabel: string | null }): string {
  return v.teacherLabel ? `${v.subject} - ${v.teacherLabel}` : v.subject
}

export type CellParse =
  | { kind: 'empty' }
  | { kind: 'ok'; subject: string; teacherId: string | null }
  | { kind: 'error'; message: string }

const SPLIT_RE = /(^|\s+)[-–]\s+/

export function parseCellText(text: string, teachers: readonly TimetableTeacherRef[]): CellParse {
  const t = text.trim()
  if (!t) return { kind: 'empty' }
  const m = SPLIT_RE.exec(t)
  const subject = (m ? t.slice(0, m.index) : t).trim()
  const teacherPart = m ? t.slice(m.index + m[0].length).trim() : ''
  if (!subject) return { kind: 'error', message: 'Thiếu tên môn' }
  if (subject.length > TIMETABLE_SUBJECT_MAX)
    return { kind: 'error', message: 'Tên môn tối đa 100 ký tự' }
  if (!teacherPart) return { kind: 'ok', subject, teacherId: null }
  const found = teacherPart.includes('@')
    ? teachers.filter((x) => normalizeEmail(x.email) === normalizeEmail(teacherPart))
    : teachers.filter((x) => foldVi(x.fullName) === foldVi(teacherPart))
  if (found.length === 0)
    return { kind: 'error', message: `Không tìm thấy giáo viên "${teacherPart}"` }
  if (found.length > 1) {
    return { kind: 'error', message: `Có nhiều giáo viên tên "${teacherPart}" — hãy ghi email` }
  }
  return { kind: 'ok', subject, teacherId: (found[0] as TimetableTeacherRef).id }
}

export function slotsToGrid(
  slots: readonly TimetableSlotDto[],
  teachers: readonly TimetableTeacherRef[]
): TimetableGrid {
  const grid = emptyTimetableGrid()
  for (const s of slots) {
    const row = TIMETABLE_GRID_ROWS.findIndex(
      (r) => r.session === s.session && r.period === s.period
    )
    const col = TIMETABLE_GRID_COLS.indexOf(s.dayOfWeek as (typeof TIMETABLE_GRID_COLS)[number])
    const target = grid[row]
    if (!target || col < 0) continue
    let teacherLabel: string | null = null
    if (s.teacherId) {
      const ref = teachers.find((t) => t.id === s.teacherId)
      const name = s.teacherName ?? ref?.fullName ?? null
      const dup =
        name !== null && teachers.filter((t) => foldVi(t.fullName) === foldVi(name)).length > 1
      teacherLabel = dup && ref ? ref.email : name
    }
    target[col] = formatCellText({ subject: s.subject, teacherLabel })
  }
  return grid
}

export function gridToSlots(
  grid: TimetableGrid,
  teachers: readonly TimetableTeacherRef[]
):
  | { ok: true; slots: TimetableCellInput[] }
  | { ok: false; errors: { row: number; col: number; message: string }[] } {
  const errors: { row: number; col: number; message: string }[] = []
  const cells = new Map<string, TimetableCellInput>()
  TIMETABLE_GRID_ROWS.forEach((r, row) => {
    TIMETABLE_GRID_COLS.forEach((d, col) => {
      const p = parseCellText(grid[row]?.[col] ?? '', teachers)
      if (p.kind === 'error') errors.push({ row, col, message: p.message })
      else if (p.kind === 'ok') {
        cells.set(`${col}|${row}`, {
          dayOfWeek: d,
          session: r.session,
          period: r.period,
          subject: p.subject,
          teacherId: p.teacherId
        })
      }
    })
  })
  if (errors.length) return { ok: false, errors }
  const slots: TimetableCellInput[] = []
  TIMETABLE_GRID_COLS.forEach((_, col) => {
    TIMETABLE_GRID_ROWS.forEach((__, row) => {
      const c = cells.get(`${col}|${row}`)
      if (c) slots.push(c)
    })
  })
  return { ok: true, slots }
}
