import { useEffect, useMemo, useState } from 'react'
import { Alert, App as AntdApp, Button, Skeleton, Space, Tooltip, Typography } from 'antd'
import {
  TIMETABLE_DAYS,
  TIMETABLE_GRID_ROWS,
  gridCellLabel,
  gridToSlots,
  parseCellText,
  pasteIntoGrid,
  slotsToGrid,
  type TimetableDto,
  type TimetableGrid,
  type TimetableSchoolDto,
  type TimetableTeacherDto
} from '@sotd/shared'
import {
  useSaveTimetable,
  useTimetable,
  useTimetableSchool,
  useTimetableTeachers
} from '../../../api/timetable'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../lib/errors'
import { clashCellKey, clashMessages } from './clash'
import { CellInput, useGridEditing, warnBeforeUnload } from './grid-edit'
import { GridHead, RowHeads, useGridStyles } from './grid-style'
import { readSaveFailure } from './save-errors'
import { weekLabel } from './week'

export interface TimetableGridEditorProps {
  classId: string
  className: string
  /** Thứ 2 của tuần đang sửa. */
  week: string
  onDirtyChange?: (dirty: boolean) => void
  /** Máy chủ báo tuần không còn hợp lệ (qua tuần mới). */
  onInvalidWeek?: () => void
}

const ROWS = TIMETABLE_GRID_ROWS.length
const COLS = TIMETABLE_DAYS.length

export function TimetableGridEditor(props: TimetableGridEditorProps) {
  const teachers = useTimetableTeachers(true)
  const data = useTimetable(props.classId, props.week, true)
  const school = useTimetableSchool(props.week, true)
  const err = teachers.error ?? data.error ?? school.error
  if (err) return <Alert type="error" title={errorMessage(err)} />
  if (!teachers.data || !data.data || !school.data) return <Skeleton active />
  return (
    <Editor
      key={`${props.classId}|${props.week}`}
      {...props}
      teachers={teachers.data}
      data={data.data}
      school={school.data}
      reload={async () => (await data.refetch()).data}
    />
  )
}

function Editor({
  classId,
  className,
  week,
  onDirtyChange,
  onInvalidWeek,
  teachers,
  data,
  school,
  reload
}: TimetableGridEditorProps & {
  teachers: TimetableTeacherDto[]
  data: TimetableDto
  school: TimetableSchoolDto
  reload: () => Promise<TimetableDto | undefined>
}) {
  const { message } = AntdApp.useApp()
  const save = useSaveTimetable()
  const styles = useGridStyles()
  const [base, setBase] = useState(data)
  // Nền so sánh chỉ tính lại khi dữ liệu lịch đổi, không tính lại khi danh sách GV tải lại.
  const [baseTeachers, setBaseTeachers] = useState(teachers)
  const initial = useMemo(() => slotsToGrid(base.slots, baseTeachers), [base, baseTeachers])
  const [grid, setGrid] = useState<TimetableGrid>(initial)
  const [serverMarks, setServerMarks] = useState(new Map<string, string>())
  const [conflict, setConflict] = useState<string | null>(null)

  const dirty = JSON.stringify(grid) !== JSON.stringify(initial)
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  useEffect(() => warnBeforeUnload(dirty), [dirty])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  const adopt = (d: TimetableDto) => {
    setBase(d)
    setBaseTeachers(teachers)
    setGrid(slotsToGrid(d.slots, teachers))
    setServerMarks(new Map())
    setConflict(null)
  }
  const stale = data.version !== base.version
  useEffect(() => {
    if (stale && !dirty) adopt(data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, dirty, data])

  const changeGrid: typeof setGrid = (v) => {
    setServerMarks(new Map())
    setGrid(v)
  }
  const ed = useGridEditing({
    grid,
    setGrid: changeGrid,
    rows: ROWS,
    cols: COLS,
    pasteInto: pasteIntoGrid,
    onIgnored: (n) => void message.info(`Bỏ qua ${n} ô nằm ngoài lưới`)
  })

  const teacherName = (id: string) => teachers.find((t) => t.id === id)?.fullName ?? ''
  const nameOfClass = (id: string) => school.classes.find((c) => c.id === id)?.name ?? className
  const parsed = useMemo(
    () => grid.map((row) => row.map((t) => parseCellText(t, teachers))),
    [grid, teachers]
  )
  const clashes = useMemo(() => {
    const mine: {
      dayOfWeek: number
      session: 'MORNING' | 'AFTERNOON'
      period: number
      teacherId: string | null
    }[] = []
    parsed.forEach((row, r) =>
      row.forEach((p, c) => {
        const rr = TIMETABLE_GRID_ROWS[r]
        const day = TIMETABLE_DAYS[c]
        if (p.kind === 'ok' && rr && day !== undefined) {
          mine.push({
            dayOfWeek: day,
            session: rr.session,
            period: rr.period,
            teacherId: p.teacherId
          })
        }
      })
    )
    const others = school.classes
      .filter((c) => c.id !== classId)
      .map((c) => ({ classId: c.id, slots: c.slots }))
    return clashMessages([...others, { classId, slots: mine }], nameOfClass, teacherName)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, school, teachers, classId])

  const cellMessage = (row: number, col: number): string | null => {
    const p = parsed[row]?.[col]
    if (p?.kind === 'error') return p.message
    const r = TIMETABLE_GRID_ROWS[row]
    const d = TIMETABLE_DAYS[col]
    if (!r || d === undefined) return null
    const k = clashCellKey(classId, d, r.session, r.period)
    return serverMarks.get(k) ?? clashes.get(k) ?? null
  }
  let errorCount = 0
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (cellMessage(r, c)) errorCount++

  const onSave = () => {
    const res = gridToSlots(grid, teachers)
    if (!res.ok) return
    save.mutate(
      { classId, week, baseVersion: base.version, slots: res.slots },
      {
        onSuccess: (d) => {
          adopt(d)
          void message.success(`Đã lưu lịch lớp ${className}`)
        },
        onError: (e) => {
          const f = readSaveFailure(e, {
            defaultClassId: classId,
            nameOfClass,
            nameOfTeacher: teacherName
          })
          setServerMarks(f.marks)
          setConflict(f.conflict ? f.message : null)
          if (e instanceof ApiError && e.code === 'invalid_week') onInvalidWeek?.()
          void message.error(f.message)
        }
      }
    )
  }
  const onReload = async () => {
    const d = await reload()
    if (d) adopt(d)
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        Mỗi ô ghi "Môn - Họ tên hoặc email giáo viên" (có thể bỏ phần giáo viên). Gõ " - " để chọn
        giáo viên từ danh sách. Có thể dán vùng ô copy từ Excel hoặc Google Sheets bằng Ctrl+V.
      </Typography.Text>
      {(conflict !== null || (stale && dirty)) && (
        <Alert
          type="warning"
          showIcon
          title={conflict ?? 'Lịch đã bị người khác sửa, hãy tải lại'}
          action={
            <Button size="small" onClick={() => void onReload()}>
              Tải lại
            </Button>
          }
        />
      )}
      {errorCount > 0 && (
        <Alert type="error" showIcon title={`Còn ${errorCount} ô lỗi — sửa trước khi lưu.`} />
      )}
      <div style={styles.frame}>
        <table {...ed.tableProps} aria-label="Lưới sửa lịch" style={styles.table}>
          <GridHead styles={styles} />
          <tbody>
            {TIMETABLE_GRID_ROWS.map((r, row) => (
              <tr key={`${r.session}${r.period}`}>
                <RowHeads row={row} styles={styles} />
                {TIMETABLE_DAYS.map((d, col) => {
                  const isActive = ed.active.row === row && ed.active.col === col
                  const p = parsed[row]?.[col]
                  const raw = grid[row]?.[col] ?? ''
                  const msg = cellMessage(row, col)
                  return (
                    <td
                      key={col}
                      ref={ed.register(row, col)}
                      role="gridcell"
                      aria-label={gridCellLabel(row, col)}
                      aria-selected={isActive}
                      aria-invalid={msg ? true : undefined}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => ed.setActive({ row, col })}
                      onDoubleClick={() => ed.beginEdit(row, col, raw)}
                      style={{
                        ...styles.bodyCell(r.session, d),
                        ...styles.sessionDivider(row),
                        boxShadow: msg ? `inset 0 0 0 2px ${styles.token.colorError}` : undefined,
                        background: msg ? styles.token.colorErrorBg : undefined,
                        outline: isActive ? `2px solid ${styles.token.colorPrimary}` : undefined,
                        outlineOffset: -2,
                        cursor: 'cell'
                      }}
                    >
                      {ed.editing?.row === row && ed.editing.col === col ? (
                        <CellInput
                          initial={ed.editing.text}
                          teachers={teachers}
                          background={styles.token.colorBgElevated}
                          outline={styles.token.colorPrimary}
                          onCommit={ed.commit}
                          onCancel={ed.cancel}
                        />
                      ) : (
                        <Tooltip title={msg}>
                          <div>
                            {p?.kind === 'ok' ? (
                              <>
                                <div style={{ fontWeight: 600, lineHeight: 1.3 }}>{p.subject}</div>
                                {p.teacherId && (
                                  <div style={{ fontSize: 12, opacity: 0.85 }}>
                                    {teacherName(p.teacherId)}
                                  </div>
                                )}
                              </>
                            ) : p?.kind === 'error' ? (
                              <div>{raw}</div>
                            ) : null}
                            {msg && (
                              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                                {msg}
                              </Typography.Text>
                            )}
                          </div>
                        </Tooltip>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Space wrap>
        <Typography.Text>{`Lưu sẽ thay toàn bộ lịch của lớp ${className} trong ${weekLabel(week)}.`}</Typography.Text>
        <Button
          type="primary"
          disabled={errorCount > 0 || !dirty}
          loading={save.isPending}
          onClick={onSave}
          data-guide="timetable.save"
        >
          Lưu
        </Button>
        {dirty && <Button onClick={() => adopt(base)}>Hoàn tác thay đổi</Button>}
      </Space>
    </Space>
  )
}
