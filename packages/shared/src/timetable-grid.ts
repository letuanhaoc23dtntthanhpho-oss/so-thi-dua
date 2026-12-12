// Lưới Lịch (10 hàng × 6 cột) thuần: đọc vùng dán từ bảng tính, đọc ô `Môn - <GV>`, lưới ⇄ danh sách ô.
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

// ---- Toàn trường (D-124) ----

export type TeacherClash = {
  teacherId: string
  dayOfWeek: number
  session: DaySession
  period: number
  classIds: string[]
}

/** GV đứng ≥ 2 lớp cùng (thứ, buổi, tiết). Kết quả sắp theo thứ, buổi, tiết, GV. */
export function findTeacherClashes(
  classes: readonly {
    classId: string
    slots: readonly {
      dayOfWeek: number
      session: DaySession
      period: number
      teacherId: string | null
    }[]
  }[]
): TeacherClash[] {
  const map = new Map<string, TeacherClash>()
  for (const c of classes) {
    for (const s of c.slots) {
      if (!s.teacherId) continue
      const key = `${s.teacherId}|${s.dayOfWeek}|${s.session}|${s.period}`
      const cur = map.get(key)
      if (!cur) {
        map.set(key, {
          teacherId: s.teacherId,
          dayOfWeek: s.dayOfWeek,
          session: s.session,
          period: s.period,
          classIds: [c.classId]
        })
      } else if (!cur.classIds.includes(c.classId)) cur.classIds.push(c.classId)
    }
  }
  return [...map.values()]
    .filter((x) => x.classIds.length >= 2)
    .sort(
      (a, b) =>
        a.dayOfWeek - b.dayOfWeek ||
        (a.session === b.session ? 0 : a.session === 'MORNING' ? -1 : 1) ||
        a.period - b.period ||
        a.teacherId.localeCompare(b.teacherId)
    )
}

/** Nhãn GV ghi vào ô: họ tên; trùng họ tên (không dấu) với GV khác ⇒ email. */
export function teacherCellLabel(
  teacher: TimetableTeacherRef,
  teachers: readonly TimetableTeacherRef[]
): string {
  const dup = teachers.filter((t) => foldVi(t.fullName) === foldVi(teacher.fullName)).length > 1
  return dup ? teacher.email : teacher.fullName
}

/** Khối của lớp (số đầu của tên, vd "10A1" ⇒ 10); 0 nếu không đọc được. */
export function gradeOfClassName(name: string): number {
  const m = /^\s*(\d{1,2})/.exec(name)
  return m ? Number(m[1]) : 0
}

/** Thứ tự lớp: khối tăng dần (không đọc được ⇒ cuối), rồi tên tự nhiên. */
export function compareClassesBySchoolOrder(a: { name: string }, b: { name: string }): number {
  const ga = gradeOfClassName(a.name) || Infinity
  const gb = gradeOfClassName(b.name) || Infinity
  if (ga !== gb) return ga < gb ? -1 : 1
  return a.name.localeCompare(b.name, 'vi', { numeric: true })
}

/** 30 hàng: Thứ 2..7 × tiết 1..5 (cột Thứ gộp dọc 5 hàng). */
export const SCHOOL_GRID_ROWS: readonly { dayOfWeek: number; period: number }[] =
  TIMETABLE_DAYS.flatMap((dayOfWeek) =>
    Array.from({ length: TIMETABLE_PERIODS.MORNING }, (_, i) => ({ dayOfWeek, period: i + 1 }))
  )
export const SCHOOL_GRID_SESSIONS: readonly DaySession[] = ['MORNING', 'AFTERNOON']

export function emptySchoolGrid(classCount: number): TimetableGrid {
  return SCHOOL_GRID_ROWS.map(() => Array.from({ length: classCount * 2 }, () => ''))
}

/** Cột `col` ⇒ lớp thứ mấy + buổi. */
export function schoolColInfo(col: number): { classIndex: number; session: DaySession } {
  return { classIndex: Math.floor(col / 2), session: col % 2 === 0 ? 'MORNING' : 'AFTERNOON' }
}

/** Dán vùng vào lưới toàn trường (ô ngoài lưới bị bỏ, đếm vào `ignored`). */
export function schoolPasteInto(
  grid: TimetableGrid,
  at: { row: number; col: number },
  table: string[][]
): { grid: TimetableGrid; ignored: number } {
  return pasteIntoGrid(grid, at, table)
}

/** Lịch các lớp ⇒ lưới toàn trường (thứ tự cột theo thứ tự `classes`). */
export function schoolSlotsToGrid(
  classes: readonly { slots: readonly TimetableSlotDto[] }[],
  teachers: readonly TimetableTeacherRef[]
): TimetableGrid {
  const grid = emptySchoolGrid(classes.length)
  classes.forEach((c, ci) => {
    for (const s of c.slots) {
      const row = SCHOOL_GRID_ROWS.findIndex(
        (r) => r.dayOfWeek === s.dayOfWeek && r.period === s.period
      )
      const target = grid[row]
      if (!target) continue
      let teacherLabel: string | null = null
      if (s.teacherId) {
        const ref = teachers.find((t) => t.id === s.teacherId)
        teacherLabel = ref ? teacherCellLabel(ref, teachers) : s.teacherName
      }
      target[ci * 2 + (s.session === 'MORNING' ? 0 : 1)] = formatCellText({
        subject: s.subject,
        teacherLabel
      })
    }
  })
  return grid
}

/** Hai cột (sáng, chiều) của một lớp trong lưới toàn trường ⇒ ô; hoặc lỗi từng ô. */
export function schoolGridToClassSlots(
  grid: TimetableGrid,
  classIndex: number,
  teachers: readonly TimetableTeacherRef[]
):
  | { ok: true; slots: TimetableCellInput[] }
  | { ok: false; errors: { row: number; col: number; message: string }[] } {
  const errors: { row: number; col: number; message: string }[] = []
  const slots: TimetableCellInput[] = []
  SCHOOL_GRID_SESSIONS.forEach((session, si) => {
    const col = classIndex * 2 + si
    SCHOOL_GRID_ROWS.forEach((r, row) => {
      const p = parseCellText(grid[row]?.[col] ?? '', teachers)
      if (p.kind === 'error') errors.push({ row, col, message: p.message })
      else if (p.kind === 'ok') {
        slots.push({
          dayOfWeek: r.dayOfWeek,
          session,
          period: r.period,
          subject: p.subject,
          teacherId: p.teacherId
        })
      }
    })
  })
  return errors.length ? { ok: false, errors } : { ok: true, slots }
}
