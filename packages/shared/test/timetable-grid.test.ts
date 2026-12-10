import { describe, expect, it } from 'vitest'
import type { TimetableSlotDto } from '../src/dto'
import {
  TIMETABLE_GRID_ROWS,
  emptyTimetableGrid,
  formatCellText,
  gridCellLabel,
  gridToSlots,
  parseCellText,
  parseClipboardTable,
  pasteIntoGrid,
  slotsToGrid
} from '../src/timetable-grid'

const T = [
  { id: 't1', fullName: 'Nguyễn Văn Bình', email: 'binh@truong.vn' },
  { id: 't2', fullName: 'Trần Thị Hoa', email: 'hoa1@truong.vn' },
  { id: 't3', fullName: 'Trần Thị Hoa', email: 'hoa2@truong.vn' }
]

describe('khung lưới', () => {
  it('9 hàng, 6 cột', () => {
    expect(TIMETABLE_GRID_ROWS).toHaveLength(9)
    expect(TIMETABLE_GRID_ROWS[0]).toEqual({ session: 'MORNING', period: 1 })
    expect(TIMETABLE_GRID_ROWS[4]).toEqual({ session: 'MORNING', period: 5 })
    expect(TIMETABLE_GRID_ROWS[5]).toEqual({ session: 'AFTERNOON', period: 1 })
    expect(gridCellLabel(5, 0)).toBe('Thứ 2 Chiều tiết 1')
    const g = emptyTimetableGrid()
    expect(g).toHaveLength(9)
    expect(g.every((r) => r.length === 6 && r.every((c) => c === ''))).toBe(true)
  })
})

describe('parseClipboardTable', () => {
  it('Excel (CRLF, dòng trống cuối)', () => {
    expect(parseClipboardTable('Toán\tVăn\r\nSinh\tLý\r\n')).toEqual([
      ['Toán', 'Văn'],
      ['Sinh', 'Lý']
    ])
  })
  it('Sheets, hàng ngắn không đệm', () => {
    expect(parseClipboardTable('Toán\tVăn\nSinh')).toEqual([['Toán', 'Văn'], ['Sinh']])
  })
  it('trim và gộp khoảng trắng', () => {
    expect(parseClipboardTable('  Toán   -  Nguyễn  Văn Bình \t\n')).toEqual([
      ['Toán - Nguyễn Văn Bình', '']
    ])
  })
  it('ô có ngoặc kép', () => {
    expect(parseClipboardTable('"Toán\nchiều"\t"Nói ""hay"""')).toEqual([
      ['Toán chiều', 'Nói "hay"']
    ])
  })
  it('chỉ bỏ một hàng trống cuối', () => {
    expect(parseClipboardTable('a\n\nb')).toEqual([['a'], [''], ['b']])
    expect(parseClipboardTable('a\n\n')).toEqual([['a'], ['']])
  })
  it('rỗng', () => {
    expect(parseClipboardTable('')).toEqual([])
  })
})

describe('pasteIntoGrid', () => {
  it('bỏ qua ô ngoài lưới, không sửa lưới gốc', () => {
    const g = emptyTimetableGrid()
    const r = pasteIntoGrid(g, { row: 8, col: 4 }, [['A', 'B', 'C'], ['D']])
    expect(r.grid[8]![4]).toBe('A')
    expect(r.grid[8]![5]).toBe('B')
    expect(r.ignored).toBe(2)
    expect(g[8]![4]).toBe('')
  })
  it('ô rỗng xóa ô', () => {
    const g = emptyTimetableGrid()
    g[2]![3] = 'Toán'
    const r = pasteIntoGrid(g, { row: 2, col: 3 }, [['']])
    expect(r.grid[2]![3]).toBe('')
    expect(r.ignored).toBe(0)
    expect(g[2]![3]).toBe('Toán')
  })
  it('dán nhiều hàng từ góc trên trái', () => {
    const r = pasteIntoGrid(emptyTimetableGrid(), { row: 1, col: 1 }, [
      ['a', 'b'],
      ['c', 'd']
    ])
    expect([r.grid[1]![1], r.grid[1]![2], r.grid[2]![1], r.grid[2]![2]]).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
  })
})

describe('formatCellText', () => {
  it('có/không GV', () => {
    expect(formatCellText({ subject: 'Toán', teacherLabel: null })).toBe('Toán')
    expect(formatCellText({ subject: 'Toán', teacherLabel: 'Bình' })).toBe('Toán - Bình')
  })
})

describe('parseCellText', () => {
  it('ô rỗng', () => {
    expect(parseCellText('', T)).toEqual({ kind: 'empty' })
    expect(parseCellText('   ', T)).toEqual({ kind: 'empty' })
  })
  it('chỉ môn', () => {
    expect(parseCellText('Toán', T)).toEqual({ kind: 'ok', subject: 'Toán', teacherId: null })
    expect(parseCellText('Toán-Lý', T)).toEqual({ kind: 'ok', subject: 'Toán-Lý', teacherId: null })
  })
  it('khớp theo tên (không dấu/hoa thường)', () => {
    expect(parseCellText('Toán - nguyen van binh', T)).toEqual({
      kind: 'ok',
      subject: 'Toán',
      teacherId: 't1'
    })
  })
  it('khớp theo email, gạch ngang dài', () => {
    expect(parseCellText('Toán – BINH@Truong.VN', T)).toEqual({
      kind: 'ok',
      subject: 'Toán',
      teacherId: 't1'
    })
    expect(parseCellText('Văn - hoa2@truong.vn', T)).toEqual({
      kind: 'ok',
      subject: 'Văn',
      teacherId: 't3'
    })
  })
  it('lỗi', () => {
    expect(parseCellText('Văn - Trần Thị Hoa', T)).toEqual({
      kind: 'error',
      message: 'Có nhiều giáo viên tên "Trần Thị Hoa" — hãy ghi email'
    })
    expect(parseCellText('Sử - Lê Văn Tám', T)).toEqual({
      kind: 'error',
      message: 'Không tìm thấy giáo viên "Lê Văn Tám"'
    })
    expect(parseCellText('Sử - e@x.vn', T)).toEqual({
      kind: 'error',
      message: 'Không tìm thấy giáo viên "e@x.vn"'
    })
    expect(parseCellText(' - Nguyễn Văn Bình', T)).toEqual({
      kind: 'error',
      message: 'Thiếu tên môn'
    })
    expect(parseCellText('x'.repeat(101), T)).toEqual({
      kind: 'error',
      message: 'Tên môn tối đa 100 ký tự'
    })
  })
  it('chỉ tách ở dấu gạch đầu tiên', () => {
    expect(parseCellText('Toán - Bình - phụ', T)).toEqual({
      kind: 'error',
      message: 'Không tìm thấy giáo viên "Bình - phụ"'
    })
  })
})

const slot = (o: Partial<TimetableSlotDto>): TimetableSlotDto => ({
  id: 's',
  dayOfWeek: 2,
  session: 'MORNING',
  period: 1,
  subject: 'Toán',
  teacherId: null,
  teacherName: null,
  ...o
})

describe('slotsToGrid / gridToSlots', () => {
  const slots = [
    slot({ teacherId: 't1', teacherName: 'Nguyễn Văn Bình' }),
    slot({
      dayOfWeek: 7,
      session: 'AFTERNOON',
      period: 4,
      subject: 'Văn',
      teacherId: 't3',
      teacherName: 'Trần Thị Hoa'
    }),
    slot({ dayOfWeek: 3, period: 2, subject: 'Sinh' })
  ]
  it('tên trùng thì ghi email', () => {
    const g = slotsToGrid(slots, T)
    expect(g[0]![0]).toBe('Toán - Nguyễn Văn Bình')
    expect(g[8]![5]).toBe('Văn - hoa2@truong.vn')
    expect(g[1]![1]).toBe('Sinh')
  })
  it('đi một vòng không mất dữ liệu', () => {
    const r = gridToSlots(slotsToGrid(slots, T), T)
    expect(r).toEqual({
      ok: true,
      slots: [
        { dayOfWeek: 2, session: 'MORNING', period: 1, subject: 'Toán', teacherId: 't1' },
        { dayOfWeek: 3, session: 'MORNING', period: 2, subject: 'Sinh', teacherId: null },
        { dayOfWeek: 7, session: 'AFTERNOON', period: 4, subject: 'Văn', teacherId: 't3' }
      ]
    })
  })
  it('gom lỗi theo hàng rồi cột', () => {
    const g = emptyTimetableGrid()
    g[5]![0] = ' - x'
    g[0]![1] = 'Sử - Lê Văn Tám'
    expect(gridToSlots(g, T)).toEqual({
      ok: false,
      errors: [
        { row: 0, col: 1, message: 'Không tìm thấy giáo viên "Lê Văn Tám"' },
        { row: 5, col: 0, message: 'Thiếu tên môn' }
      ]
    })
  })
  it('lưới rỗng', () => {
    expect(gridToSlots(emptyTimetableGrid(), T)).toEqual({ ok: true, slots: [] })
  })
  it('sắp theo Thứ, buổi, tiết', () => {
    const g = emptyTimetableGrid()
    g[5]![0] = 'B'
    g[0]![1] = 'C'
    g[4]![0] = 'A'
    const r = gridToSlots(g, T)
    expect(r.ok && r.slots.map((s) => s.subject)).toEqual(['A', 'B', 'C'])
  })
})
