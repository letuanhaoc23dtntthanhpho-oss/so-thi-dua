import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Alert, App as AntdApp, Button, Input, Popconfirm, Skeleton, Space, Typography } from 'antd'
import {
  DAY_SESSION_LABEL,
  TIMETABLE_DAYS,
  TIMETABLE_GRID_ROWS,
  dayOfWeekLabel,
  gridCellLabel,
  gridToSlots,
  parseCellText,
  parseClipboardTable,
  pasteIntoGrid,
  slotsToGrid,
  type TimetableGrid,
  type TimetableSlotDto,
  type TimetableTeacherDto
} from '@sotd/shared'
import { useSaveTimetable, useTimetableTeachers } from '../../../api/timetable'
import { errorMessage } from '../../../lib/errors'

export interface TimetableGridEditorProps {
  classId: string
  className: string
  slots: TimetableSlotDto[]
  onDone: () => void
}

const ROWS = TIMETABLE_GRID_ROWS.length
const COLS = TIMETABLE_DAYS.length
const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v))

export function TimetableGridEditor(props: TimetableGridEditorProps) {
  const teachers = useTimetableTeachers(true)
  if (teachers.error) return <Alert type="error" message={errorMessage(teachers.error)} />
  if (!teachers.data) return <Skeleton active />
  return <Editor {...props} teachers={teachers.data} />
}

function Editor({
  classId,
  className,
  slots,
  onDone,
  teachers
}: TimetableGridEditorProps & { teachers: TimetableTeacherDto[] }) {
  const { message } = AntdApp.useApp()
  const save = useSaveTimetable()
  const [initial] = useState(() => slotsToGrid(slots, teachers))
  const [grid, setGrid] = useState<TimetableGrid>(initial)
  const [active, setActive] = useState({ row: 0, col: 0 })
  const [editing, setEditing] = useState<string | null>(null)
  const cells = useRef(new Map<string, HTMLTableCellElement>())
  const skipBlur = useRef(false)

  const parsed = grid.map((row) => row.map((t) => parseCellText(t, teachers)))
  const errorCount = parsed.flat().filter((p) => p.kind === 'error').length
  const dirty = JSON.stringify(grid) !== JSON.stringify(initial)

  const focusCell = (row: number, col: number) =>
    setTimeout(() => cells.current.get(`${row}:${col}`)?.focus(), 0)
  const move = (row: number, col: number) => {
    const r = clamp(row, ROWS - 1)
    const c = clamp(col, COLS - 1)
    setActive({ row: r, col: c })
    focusCell(r, c)
  }
  const setCell = (row: number, col: number, value: string) =>
    setGrid((g) => g.map((r, i) => (i === row ? r.map((t, j) => (j === col ? value : t)) : r)))

  const commit = (dRow: number, dCol: number) => {
    if (editing === null) return
    skipBlur.current = true
    setCell(active.row, active.col, editing.trim())
    setEditing(null)
    move(active.row + dRow, active.col + dCol)
  }
  const cancel = () => {
    skipBlur.current = true
    setEditing(null)
    focusCell(active.row, active.col)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    if (editing !== null) return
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
        skipBlur.current = false
        return setEditing(grid[row]?.[col] ?? '')
      case 'Delete':
      case 'Backspace':
        e.preventDefault()
        return setCell(row, col, '')
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault()
          skipBlur.current = false
          setEditing(e.key)
        }
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLTableElement>) => {
    if (editing !== null) return
    e.preventDefault()
    const table = parseClipboardTable(e.clipboardData.getData('text/plain'))
    const res = pasteIntoGrid(grid, active, table)
    setGrid(res.grid)
    if (res.ignored > 0) void message.info(`Bỏ qua ${res.ignored} ô nằm ngoài lưới`)
  }

  const onSave = () => {
    const res = gridToSlots(grid, teachers)
    if (!res.ok) return
    save.mutate(
      { classId, slots: res.slots },
      {
        onSuccess: () => {
          void message.success(`Đã lưu lịch lớp ${className}`)
          onDone()
        },
        onError: (e) => void message.error(errorMessage(e))
      }
    )
  }

  const th = { border: '1px solid #d9d9d9', padding: 6, background: '#fafafa' } as const

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        Mỗi ô ghi "Môn - Họ tên hoặc email giáo viên" (có thể bỏ phần giáo viên). Có thể dán vùng ô
        copy từ Excel hoặc Google Sheets bằng Ctrl+V.
      </Typography.Text>
      {errorCount > 0 && (
        <Alert type="error" showIcon message={`Còn ${errorCount} ô lỗi — sửa trước khi lưu.`} />
      )}
      <div style={{ overflowX: 'auto' }}>
        <table
          role="grid"
          aria-label="Lưới sửa lịch"
          style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        >
          <thead>
            <tr>
              <th style={{ ...th, width: 60 }}>Buổi</th>
              <th style={{ ...th, width: 50 }}>Tiết</th>
              {TIMETABLE_DAYS.map((d) => (
                <th key={d} style={th}>
                  {dayOfWeekLabel(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TIMETABLE_GRID_ROWS.map((r, row) => (
              <tr key={`${r.session}${r.period}`}>
                <td style={th}>{DAY_SESSION_LABEL[r.session]}</td>
                <td style={th}>{r.period}</td>
                {TIMETABLE_DAYS.map((_, col) => {
                  const isActive = active.row === row && active.col === col
                  const p = parsed[row]?.[col]
                  const raw = grid[row]?.[col] ?? ''
                  const isError = p?.kind === 'error'
                  return (
                    <td
                      key={col}
                      ref={(el) => {
                        if (el) cells.current.set(`${row}:${col}`, el)
                        else cells.current.delete(`${row}:${col}`)
                      }}
                      role="gridcell"
                      aria-label={gridCellLabel(row, col)}
                      aria-selected={isActive}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => setActive({ row, col })}
                      onDoubleClick={() => {
                        setActive({ row, col })
                        skipBlur.current = false
                        setEditing(raw)
                      }}
                      style={{
                        border: isError ? '2px solid #ff4d4f' : '1px solid #d9d9d9',
                        outline: isActive ? '2px solid #1677ff' : undefined,
                        padding: 4,
                        verticalAlign: 'top',
                        height: 52,
                        overflow: 'hidden'
                      }}
                    >
                      {isActive && editing !== null ? (
                        <Input
                          aria-label="Nội dung ô"
                          autoFocus
                          value={editing}
                          onChange={(e) => setEditing(e.target.value)}
                          onBlur={() => {
                            if (skipBlur.current) {
                              skipBlur.current = false
                              return
                            }
                            commit(0, 0)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              commit(1, 0)
                            } else if (e.key === 'Tab') {
                              e.preventDefault()
                              commit(0, 1)
                            } else if (e.key === 'Escape') {
                              e.preventDefault()
                              cancel()
                            }
                          }}
                        />
                      ) : p?.kind === 'ok' ? (
                        <>
                          <div>{p.subject}</div>
                          {p.teacherId && (
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                              {teachers.find((t) => t.id === p.teacherId)?.fullName}
                            </Typography.Text>
                          )}
                        </>
                      ) : isError ? (
                        <>
                          <div>{raw}</div>
                          <Typography.Text type="danger" style={{ fontSize: 12 }}>
                            {p.message}
                          </Typography.Text>
                        </>
                      ) : null}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Space wrap>
        <Typography.Text>{`Lưu sẽ thay toàn bộ lịch của lớp ${className}.`}</Typography.Text>
        <Button type="primary" disabled={errorCount > 0} loading={save.isPending} onClick={onSave}>
          Lưu
        </Button>
        {dirty ? (
          <Popconfirm
            title="Bỏ các thay đổi chưa lưu?"
            okText="Bỏ thay đổi"
            cancelText="Tiếp tục sửa"
            onConfirm={onDone}
          >
            <Button>Hủy</Button>
          </Popconfirm>
        ) : (
          <Button onClick={onDone}>Hủy</Button>
        )}
      </Space>
    </Space>
  )
}
