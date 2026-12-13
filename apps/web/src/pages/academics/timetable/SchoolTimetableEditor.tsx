import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Alert, App as AntdApp, Button, Skeleton, Space, Tooltip, Typography } from 'antd'
import {
  DAY_SESSION_LABEL,
  SCHOOL_GRID_ROWS,
  SCHOOL_GRID_SESSIONS,
  dayOfWeekLabel,
  parseCellText,
  schoolGridToClassSlots,
  schoolPasteInto,
  schoolSlotsToGrid,
  type TimetableGrid,
  type TimetableSchoolDto,
  type TimetableTeacherDto
} from '@sotd/shared'
import {
  useSaveTimetableSchool,
  useTimetableSchool,
  useTimetableTeachers
} from '../../../api/timetable'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../lib/errors'
import { clashCellKey, clashMessages } from './clash'
import { CellInput, useGridEditing, warnBeforeUnload } from './grid-edit'
import { useGridStyles } from './grid-style'
import { readSaveFailure } from './save-errors'

export interface SchoolTimetableEditorProps {
  /** Thứ 2 của tuần đang sửa. */
  week: string
  onDirtyChange?: (dirty: boolean) => void
  /** Máy chủ báo tuần không còn hợp lệ (qua tuần mới). */
  onInvalidWeek?: () => void
}

const DAY_W = 56
const PERIOD_W = 48
const COL_W = 116
const HEAD_H = 36

export function SchoolTimetableEditor(props: SchoolTimetableEditorProps) {
  const teachers = useTimetableTeachers(true)
  const school = useTimetableSchool(props.week, true)
  const err = teachers.error ?? school.error
  if (err) return <Alert type="error" title={errorMessage(err)} />
  if (!teachers.data || !school.data) return <Skeleton active />
  return (
    <Editor
      key={props.week}
      {...props}
      teachers={teachers.data}
      data={school.data}
      reload={async () => (await school.refetch()).data}
    />
  )
}

type Slot = {
  dayOfWeek: number
  session: 'MORNING' | 'AFTERNOON'
  period: number
  teacherId: string | null
}

function Editor({
  week,
  onDirtyChange,
  onInvalidWeek,
  teachers,
  data,
  reload
}: SchoolTimetableEditorProps & {
  teachers: TimetableTeacherDto[]
  data: TimetableSchoolDto
  reload: () => Promise<TimetableSchoolDto | undefined>
}) {
  const { message } = AntdApp.useApp()
  const save = useSaveTimetableSchool()
  const styles = useGridStyles()
  const [base, setBase] = useState(data)
  const classes = base.classes
  // Nền so sánh chỉ tính lại khi dữ liệu lịch đổi, không tính lại khi danh sách GV tải lại.
  const [baseTeachers, setBaseTeachers] = useState(teachers)
  const initial = useMemo(() => schoolSlotsToGrid(classes, baseTeachers), [classes, baseTeachers])
  const [grid, setGrid] = useState<TimetableGrid>(initial)
  const [serverMarks, setServerMarks] = useState(new Map<string, string>())
  const [conflict, setConflict] = useState<string | null>(null)

  const changed = useMemo(() => {
    let n = 0
    grid.forEach((row, r) =>
      row.forEach((t, c) => {
        if (t !== (initial[r]?.[c] ?? '')) n++
      })
    )
    return n
  }, [grid, initial])
  const dirty = changed > 0
  /** Lớp có ô thay đổi (chỉ các lớp này được gửi lên và bị chặn lưu khi lỗi). */
  const changedCols = useMemo(() => {
    const set = new Set<number>()
    grid.forEach((row, r) =>
      row.forEach((t, c) => {
        if (t !== (initial[r]?.[c] ?? '')) set.add(Math.floor(c / 2))
      })
    )
    return set
  }, [grid, initial])
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  useEffect(() => warnBeforeUnload(dirty), [dirty])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  const adopt = (d: TimetableSchoolDto) => {
    setBase(d)
    setBaseTeachers(teachers)
    setGrid(schoolSlotsToGrid(d.classes, teachers))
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
  const colCount = classes.length * 2
  const ed = useGridEditing({
    grid,
    setGrid: changeGrid,
    rows: SCHOOL_GRID_ROWS.length,
    cols: colCount,
    pasteInto: schoolPasteInto,
    onIgnored: (n) => void message.info(`Bỏ qua ${n} ô nằm ngoài lưới`)
  })

  const teacherName = (id: string) => teachers.find((t) => t.id === id)?.fullName ?? ''
  const nameOfClass = (id: string) => classes.find((c) => c.id === id)?.name ?? ''
  const parsed = useMemo(
    () => grid.map((row) => row.map((t) => parseCellText(t, teachers))),
    [grid, teachers]
  )
  const clashes = useMemo(() => {
    const per: { classId: string; slots: Slot[] }[] = classes.map((c) => ({
      classId: c.id,
      slots: []
    }))
    parsed.forEach((row, r) =>
      row.forEach((p, c) => {
        const rr = SCHOOL_GRID_ROWS[r]
        const target = per[Math.floor(c / 2)]
        if (p.kind === 'ok' && rr && target) {
          target.slots.push({
            dayOfWeek: rr.dayOfWeek,
            session: c % 2 === 0 ? 'MORNING' : 'AFTERNOON',
            period: rr.period,
            teacherId: p.teacherId
          })
        }
      })
    )
    return clashMessages(per, nameOfClass, teacherName)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, classes, teachers])

  const cellMessage = (row: number, col: number): string | null => {
    const p = parsed[row]?.[col]
    if (p?.kind === 'error') return p.message
    const r = SCHOOL_GRID_ROWS[row]
    const cls = classes[Math.floor(col / 2)]
    if (!r || !cls) return null
    const k = clashCellKey(cls.id, r.dayOfWeek, col % 2 === 0 ? 'MORNING' : 'AFTERNOON', r.period)
    return serverMarks.get(k) ?? clashes.get(k) ?? null
  }
  // Lỗi ở lớp có thay đổi chặn lưu; lỗi ở lớp không đụng tới chỉ là cảnh báo (máy chủ không kiểm tra).
  let errorCount = 0
  let warnCount = 0
  for (let r = 0; r < SCHOOL_GRID_ROWS.length; r++)
    for (let c = 0; c < colCount; c++)
      if (cellMessage(r, c)) {
        if (changedCols.has(Math.floor(c / 2))) errorCount++
        else warnCount++
      }

  const onSave = () => {
    const out: { classId: string; slots: ReturnType<typeof slotsOf> }[] = []
    function slotsOf(ci: number) {
      const res = schoolGridToClassSlots(grid, ci, teachers)
      return res.ok ? res.slots : []
    }
    classes.forEach((c, ci) => {
      const cols = [ci * 2, ci * 2 + 1]
      const diff = grid.some((row, r) => cols.some((k) => row[k] !== (initial[r]?.[k] ?? '')))
      if (diff) out.push({ classId: c.id, slots: slotsOf(ci) })
    })
    if (out.length === 0) return
    save.mutate(
      { week, baseVersion: base.version, classes: out },
      {
        onSuccess: (d) => {
          adopt(d)
          void message.success(`Đã lưu lịch ${out.length} lớp`)
        },
        onError: (e) => {
          const f = readSaveFailure(e, { nameOfClass, nameOfTeacher: teacherName })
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

  const line = `1px solid ${styles.token.colorBorderSecondary}`
  const head = (extra: CSSProperties): CSSProperties => ({
    position: 'sticky',
    height: HEAD_H,
    padding: '0 6px',
    textAlign: 'center',
    fontWeight: 600,
    background: styles.token.colorPrimary,
    color: styles.token.colorWhite,
    borderBottom: line,
    borderRight: line,
    ...extra
  })
  const side = (left: number, w: number): CSSProperties => ({
    position: 'sticky',
    left,
    zIndex: 2,
    width: w,
    textAlign: 'center',
    verticalAlign: 'middle',
    fontWeight: 600,
    background: styles.token.colorBgContainer,
    borderBottom: styles.cellLine,
    borderRight: styles.cellLine
  })
  // Hàng/cột cuối bỏ kẻ vì đã có viền khung ngay bên cạnh.
  const isLastCol = (col: number) => col === classes.length * 2 - 1
  const bottomEdge = (row: number): CSSProperties =>
    row === SCHOOL_GRID_ROWS.length - 1 ? { borderBottom: 'none' } : {}

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        Mỗi ô ghi "Môn" hoặc "Môn - Họ tên giáo viên". Gõ " - " để chọn giáo viên từ danh sách. Có
        thể dán vùng ô copy từ Excel hoặc Google Sheets bằng Ctrl+V vào ô đang chọn.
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
      {warnCount > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`${warnCount} ô cảnh báo ở lớp chưa sửa (không chặn lưu).`}
        />
      )}
      {classes.length === 0 ? (
        <Alert type="info" title="Chưa có lớp nào" />
      ) : (
        <div style={{ ...styles.frame, width: 'fit-content', maxWidth: '100%' }}>
          <table
            {...ed.tableProps}
            aria-label="Lưới sửa toàn trường"
            style={{
              ...styles.table,
              width: DAY_W + PERIOD_W + classes.length * COL_W * 2,
              minWidth: undefined
            }}
          >
            <colgroup>
              <col style={{ width: DAY_W }} />
              <col style={{ width: PERIOD_W }} />
              {classes.flatMap((c) => [
                <col key={`${c.id}m`} style={{ width: COL_W }} />,
                <col key={`${c.id}a`} style={{ width: COL_W }} />
              ])}
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2} style={head({ top: 0, left: 0, zIndex: 4, width: DAY_W })}>
                  THỨ
                </th>
                <th rowSpan={2} style={head({ top: 0, left: DAY_W, zIndex: 4, width: PERIOD_W })}>
                  TIẾT
                </th>
                {classes.map((c, ci) => (
                  <th
                    key={c.id}
                    colSpan={2}
                    style={head({
                      top: 0,
                      zIndex: 3,
                      ...(ci === classes.length - 1 && { borderRight: 'none' })
                    })}
                  >
                    {c.name}
                  </th>
                ))}
              </tr>
              <tr>
                {classes.flatMap((c, ci) =>
                  SCHOOL_GRID_SESSIONS.map((s, si) => (
                    <th
                      key={`${c.id}${s}`}
                      style={head({
                        top: HEAD_H,
                        zIndex: 3,
                        fontWeight: 400,
                        ...(isLastCol(ci * 2 + si) && { borderRight: 'none' })
                      })}
                    >
                      {DAY_SESSION_LABEL[s]}
                    </th>
                  ))
                )}
              </tr>
            </thead>
            <tbody>
              {SCHOOL_GRID_ROWS.map((r, row) => (
                <tr key={`${r.dayOfWeek}${r.period}`}>
                  {r.period === 1 && (
                    <td rowSpan={5} style={{ ...side(0, DAY_W), ...bottomEdge(row + 4) }}>
                      {dayOfWeekLabel(r.dayOfWeek)}
                    </td>
                  )}
                  <td
                    style={{
                      ...side(DAY_W, PERIOD_W),
                      ...bottomEdge(row),
                      fontWeight: 400,
                      color: styles.token.colorTextSecondary
                    }}
                  >
                    {r.period}
                  </td>
                  {classes.flatMap((c, ci) =>
                    SCHOOL_GRID_SESSIONS.map((s, si) => {
                      const col = ci * 2 + si
                      const isActive = ed.active.row === row && ed.active.col === col
                      const p = parsed[row]?.[col]
                      const raw = grid[row]?.[col] ?? ''
                      const msg = cellMessage(row, col)
                      const blocking = msg !== null && changedCols.has(ci)
                      return (
                        <td
                          key={col}
                          ref={ed.register(row, col)}
                          role="gridcell"
                          aria-label={`${c.name} ${dayOfWeekLabel(r.dayOfWeek)} ${DAY_SESSION_LABEL[s]} tiết ${r.period}`}
                          aria-selected={isActive}
                          aria-invalid={blocking ? true : undefined}
                          tabIndex={isActive ? 0 : -1}
                          onClick={() => ed.setActive({ row, col })}
                          onDoubleClick={() => ed.beginEdit(row, col, raw)}
                          style={{
                            ...styles.bodyCell(s, 0),
                            ...bottomEdge(row),
                            ...(isLastCol(col) && { borderRight: 'none' }),
                            height: 48,
                            padding: '2px 6px',
                            fontSize: 13,
                            boxShadow: msg
                              ? `inset 0 0 0 2px ${blocking ? styles.token.colorError : styles.token.colorWarning}`
                              : undefined,
                            background: msg
                              ? blocking
                                ? styles.token.colorErrorBg
                                : styles.token.colorWarningBg
                              : si === 1
                                ? styles.token.colorFillQuaternary
                                : styles.token.colorBgContainer,
                            outline: isActive
                              ? `2px solid ${styles.token.colorPrimary}`
                              : undefined,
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
                              <div style={{ minHeight: 36 }}>
                                {p?.kind === 'ok' ? (
                                  <>
                                    <div style={{ fontWeight: 600, lineHeight: 1.25 }}>
                                      {p.subject}
                                    </div>
                                    {p.teacherId && (
                                      <div style={{ fontSize: 11, opacity: 0.85 }}>
                                        {teacherName(p.teacherId)}
                                      </div>
                                    )}
                                  </>
                                ) : p?.kind === 'error' ? (
                                  <div>{raw}</div>
                                ) : null}
                              </div>
                            </Tooltip>
                          )}
                        </td>
                      )
                    })
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Space wrap>
        <Typography.Text>
          {changed > 0 ? `${changed} ô đã thay đổi` : 'Chưa có thay đổi'}
        </Typography.Text>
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
