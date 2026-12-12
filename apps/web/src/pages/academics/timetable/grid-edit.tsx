import {
  useCallback,
  useRef,
  useState,
  type ClipboardEvent,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction
} from 'react'
import { AutoComplete, Input } from 'antd'
import {
  foldVi,
  parseClipboardTable,
  teacherCellLabel,
  type TimetableGrid,
  type TimetableTeacherDto
} from '@sotd/shared'

const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v))
const SEP = ' - '

/** Phần đã gõ sau " - " (gợi ý GV); `null` nếu chưa gõ dấu phân cách. */
export function teacherQuery(text: string): { subject: string; query: string } | null {
  const i = text.indexOf(SEP)
  if (i < 0) return null
  return { subject: text.slice(0, i).trim(), query: text.slice(i + SEP.length).trim() }
}

/** Gợi ý GV lọc theo phần đã gõ (không dấu, không phân biệt hoa thường; khớp cả email). */
export function teacherOptions(text: string, teachers: readonly TimetableTeacherDto[]) {
  const q = teacherQuery(text)
  if (!q) return []
  const key = foldVi(q.query)
  // Hạng khớp: 0 = đúng hệt tên, 1 = đầu tên, 2 = chứa (tên/email), -1 = không khớp.
  const rank = (t: TimetableTeacherDto): number => {
    if (!key) return 2
    const name = foldVi(t.fullName)
    if (name === key) return 0
    if (name.startsWith(key)) return 1
    return name.includes(key) || t.email.toLowerCase().includes(key) ? 2 : -1
  }
  return teachers
    .map((t) => ({ t, r: rank(t) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.t)
    .slice(0, 50)
    .map((t) => ({
      value: `${q.subject}${SEP}${teacherCellLabel(t, teachers)}`,
      label: `${t.fullName} (${t.email})`
    }))
}

/** Ô đang sửa: ô nhập nhiều dòng phủ kín ô + danh sách GV sau " - ". */
export function CellInput({
  initial,
  teachers,
  background,
  outline,
  onCommit,
  onCancel
}: {
  initial: string
  teachers: readonly TimetableTeacherDto[]
  background: string
  outline: string
  /** dRow/dCol: ô kế tiếp cần chuyển tới. */
  onCommit: (text: string, dRow: number, dCol: number) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  const done = useRef(false)
  /** Người dùng đã chủ động chọn (mũi tên/rê chuột) một gợi ý ⇒ Enter mới nhận gợi ý. */
  const highlighted = useRef(false)
  const options = teacherOptions(text, teachers)
  const finish = (value: string, dRow: number, dCol: number) => {
    if (done.current) return
    done.current = true
    onCommit(value.trim(), dRow, dCol)
  }
  const fill = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%'
  } as const
  return (
    <AutoComplete
      value={text}
      options={options}
      filterOption={false}
      popupMatchSelectWidth={false}
      styles={{ popup: { root: { minWidth: 240 } } }}
      style={fill}
      defaultActiveFirstOption={false}
      onActive={(v) => {
        highlighted.current = v !== null && v !== undefined
      }}
      onChange={(v) => {
        highlighted.current = false
        setText(v)
      }}
      onSelect={(v: string) => finish(v, 1, 0)}
    >
      <Input.TextArea
        aria-label="Nội dung ô"
        autoFocus
        variant="borderless"
        style={{
          ...fill,
          borderRadius: 0,
          padding: '4px 8px',
          resize: 'none',
          lineHeight: 1.35,
          background,
          boxShadow: `inset 0 0 0 2px ${outline}`
        }}
        onFocus={(e) => {
          const n = e.target.value.length
          e.target.setSelectionRange(n, n)
        }}
        onBlur={() => finish(text, 0, 0)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (options.length > 0 && highlighted.current) return // danh sách gợi ý nhận Enter
            e.preventDefault()
            finish(text, 1, 0)
          } else if (e.key === 'Tab') {
            e.preventDefault()
            finish(text, 0, 1)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            if (done.current) return
            done.current = true
            onCancel()
          }
        }}
      />
    </AutoComplete>
  )
}

/** Di chuyển ô, mở/đóng ô sửa, dán vùng — dùng chung cho lưới một lớp và lưới toàn trường. */
export function useGridEditing(args: {
  grid: TimetableGrid
  setGrid: Dispatch<SetStateAction<TimetableGrid>>
  rows: number
  cols: number
  pasteInto: (
    grid: TimetableGrid,
    at: { row: number; col: number },
    table: string[][]
  ) => { grid: TimetableGrid; ignored: number }
  onIgnored: (n: number) => void
}) {
  const { grid, setGrid, rows, cols, pasteInto, onIgnored } = args
  const [active, setActive] = useState({ row: 0, col: 0 })
  const [editing, setEditing] = useState<{ row: number; col: number; text: string } | null>(null)
  const cells = useRef(new Map<string, HTMLTableCellElement>())

  const focusCell = (row: number, col: number) =>
    setTimeout(() => cells.current.get(`${row}:${col}`)?.focus(), 0)
  const move = (row: number, col: number) => {
    const r = clamp(row, rows - 1)
    const c = clamp(col, cols - 1)
    setActive({ row: r, col: c })
    focusCell(r, c)
  }
  const setCell = useCallback(
    (row: number, col: number, value: string) =>
      setGrid((g) => g.map((r, i) => (i === row ? r.map((t, j) => (j === col ? value : t)) : r))),
    [setGrid]
  )
  const beginEdit = (row: number, col: number, text: string) => {
    setActive({ row, col })
    setEditing({ row, col, text })
  }
  const commit = (text: string, dRow: number, dCol: number) => {
    if (!editing) return
    setCell(editing.row, editing.col, text)
    setEditing(null)
    move(editing.row + dRow, editing.col + dCol)
  }
  const cancel = () => {
    if (editing) focusCell(editing.row, editing.col)
    setEditing(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    if (editing) return
    const { row, col } = active
    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault()
        return move(row - 1, col)
      case 'ArrowDown':
        e.preventDefault()
        return move(row + 1, col)
      case 'ArrowLeft':
        e.preventDefault()
        return move(row, col - 1)
      case 'ArrowRight':
        e.preventDefault()
        return move(row, col + 1)
      case 'Enter':
      case 'F2':
        e.preventDefault()
        return beginEdit(row, col, grid[row]?.[col] ?? '')
      case 'Delete':
      case 'Backspace':
        e.preventDefault()
        return setCell(row, col, '')
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault()
          beginEdit(row, col, e.key)
        }
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLTableElement>) => {
    if (editing) return
    e.preventDefault()
    const table = parseClipboardTable(e.clipboardData.getData('text/plain'))
    const res = pasteInto(grid, active, table)
    setGrid(res.grid)
    if (res.ignored > 0) onIgnored(res.ignored)
  }

  const register = (row: number, col: number) => (el: HTMLTableCellElement | null) => {
    if (el) cells.current.set(`${row}:${col}`, el)
    else cells.current.delete(`${row}:${col}`)
  }

  return {
    active,
    setActive,
    editing,
    beginEdit,
    commit,
    cancel,
    register,
    tableProps: { role: 'grid', onKeyDown, onPaste }
  }
}

/** Cảnh báo rời trang khi còn thay đổi chưa lưu. */
export function warnBeforeUnload(on: boolean): () => void {
  if (!on) return () => undefined
  const h = (e: BeforeUnloadEvent) => {
    e.preventDefault()
    e.returnValue = ''
  }
  window.addEventListener('beforeunload', h)
  return () => window.removeEventListener('beforeunload', h)
}
