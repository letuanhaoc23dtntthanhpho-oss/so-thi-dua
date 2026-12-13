import { Suspense, lazy, useCallback, useContext, useEffect, useState } from 'react'
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router'
import {
  App as AntdApp,
  Empty,
  Grid,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tabs,
  Typography,
  theme
} from 'antd'
import {
  DAY_SESSION_LABEL,
  TIMETABLE_DAYS,
  TIMETABLE_GRID_ROWS,
  dayOfWeekLabel,
  type TimetableDto,
  type TimetableSlotDto
} from '@sotd/shared'
import { useClasses } from '../../../api/classes'
import { ApiError } from '../../../api/client'
import { useTimetable } from '../../../api/timetable'
import { useAuth } from '../../../auth/AuthProvider'
import { QueryErrorResult } from '../../../components/QueryState'
import { dayMonth, timetableWeeks } from './week'
import { GridHead, RowHeads, startsNewSession, todayDayOfWeek, useGridStyles } from './grid-style'

const SchoolTimetableEditor = lazy(() =>
  import('./SchoolTimetableEditor').then((m) => ({ default: m.SchoolTimetableEditor }))
)
const TimetableGridEditor = lazy(() =>
  import('./TimetableGridEditor').then((m) => ({ default: m.TimetableGridEditor }))
)

type Mode = 'view' | 'school' | 'class'

/** Hỏi xác nhận khi chuyển trang trong ứng dụng lúc còn thay đổi chưa lưu (cần data router). */
function NavBlocker({ when }: { when: boolean }) {
  const { modal } = AntdApp.useApp()
  const blocker = useBlocker(when)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    modal.confirm({
      title: 'Bỏ các thay đổi chưa lưu?',
      content: 'Rời trang sẽ mất các thay đổi chưa lưu.',
      okText: 'Bỏ thay đổi',
      cancelText: 'Tiếp tục sửa',
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocker.state])
  return null
}

/** Tuần hiện tại sau nửa đêm/đổi ngày: tính lại khi quay lại cửa sổ và mỗi vài phút. */
const WEEK_REFRESH_MS = 5 * 60_000

function slotAt(slots: TimetableSlotDto[], day: number, row: number): TimetableSlotDto | undefined {
  const r = TIMETABLE_GRID_ROWS[row]
  return slots.find((s) => s.dayOfWeek === day && s.session === r?.session && s.period === r.period)
}

function ViewTable({ data }: { data: TimetableDto }) {
  const styles = useGridStyles()
  return (
    <Space direction="vertical" size="small" style={{ width: '100%' }}>
      <div style={styles.frame}>
        <table style={styles.table} aria-label="Lịch lớp">
          <GridHead styles={styles} />
          <tbody>
            {TIMETABLE_GRID_ROWS.map((r, i) => (
              <tr key={`${r.session}${r.period}`}>
                <RowHeads row={i} styles={styles} />
                {TIMETABLE_DAYS.map((d) => {
                  const s = slotAt(data.slots, d, i)
                  return (
                    <td
                      key={d}
                      style={{ ...styles.bodyCell(r.session, d), ...styles.sessionDivider(i) }}
                    >
                      {s && (
                        <>
                          <div style={{ fontWeight: 600, lineHeight: 1.3 }}>{s.subject}</div>
                          {s.teacherName && (
                            <div style={{ fontSize: 12, opacity: 0.85 }}>{s.teacherName}</div>
                          )}
                        </>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Space>
  )
}

function DayList({ data }: { data: TimetableDto }) {
  const [day, setDay] = useState<number>(todayDayOfWeek())
  const { token } = theme.useToken()
  return (
    <>
      <Segmented
        block
        aria-label="Chọn thứ"
        value={day}
        onChange={(v) => setDay(Number(v))}
        options={TIMETABLE_DAYS.map((d) => ({ value: d, label: dayOfWeekLabel(d) }))}
      />
      <ul style={{ listStyle: 'none', padding: 0, marginTop: 12 }}>
        {TIMETABLE_GRID_ROWS.map((r, i) => {
          const s = slotAt(data.slots, day, i)
          const text = s ? `${s.subject}${s.teacherName ? ` — ${s.teacherName}` : ''}` : 'Trống'
          return (
            <li
              key={`${r.session}${r.period}`}
              style={{
                padding: '8px 10px',
                marginBottom: 6,
                borderRadius: 4,
                border: '1px solid rgba(0, 0, 0, 0.06)',
                background: s ? '#fff' : 'transparent',
                // Ranh giới Sáng / Chiều, giống đường phân cách ở bảng máy tính.
                ...(startsNewSession(i)
                  ? { marginTop: 14, borderTop: `3px solid ${token.colorPrimary}` }
                  : {})
              }}
            >
              {`${DAY_SESSION_LABEL[r.session]} · Tiết ${r.period}: ${text}`}
            </li>
          )
        })}
      </ul>
    </>
  )
}

export function TimetableTab() {
  const { me } = useAuth()
  const { modal } = AntdApp.useApp()
  const screens = Grid.useBreakpoint()
  const isStudent = me?.user.role === 'STUDENT'
  const classes = useClasses(false)
  const hasDataRouter = useContext(UNSAFE_DataRouterContext) !== null
  const [weeks, setWeeks] = useState(() => timetableWeeks())
  const [week, setWeek] = useState(weeks.current)
  const refreshWeeks = useCallback(() => {
    setWeeks((w) => {
      const n = timetableWeeks()
      return n.current === w.current ? w : n
    })
  }, [])
  useEffect(() => {
    const id = window.setInterval(refreshWeeks, WEEK_REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshWeeks()
    }
    window.addEventListener('focus', refreshWeeks)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', refreshWeeks)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshWeeks])
  // Tuần đang chọn không còn là tuần này/tuần sau (đã qua tuần mới) ⇒ về tuần hiện tại.
  useEffect(() => {
    if (week !== weeks.current && week !== weeks.next) setWeek(weeks.current)
  }, [week, weeks])
  const resetWeek = useCallback(() => {
    const n = timetableWeeks()
    setWeeks(n)
    setWeek(n.current)
  }, [])
  const [mode, setMode] = useState<Mode>('view')
  const [picked, setPicked] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const onDirtyChange = useCallback((d: boolean) => setDirty(d), [])

  const classId = isStudent
    ? null
    : (picked ?? me?.homeroomClasses[0]?.id ?? classes.data?.[0]?.id ?? null)
  const enabled = Boolean(me) && (isStudent || classId !== null)
  const { data, isLoading, error, refetch } = useTimetable(classId, week, enabled)
  const invalidWeek = error instanceof ApiError && error.code === 'invalid_week'
  useEffect(() => {
    if (invalidWeek) {
      resetWeek()
      void refetch()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidWeek, resetWeek])
  if (!me) return null

  /** Có thay đổi chưa lưu ⇒ hỏi trước khi chuyển tab/tuần/lớp. */
  const guard = (action: () => void) => {
    if (!dirty) return action()
    modal.confirm({
      title: 'Bỏ các thay đổi chưa lưu?',
      content: 'Chuyển đi sẽ mất các thay đổi chưa lưu.',
      okText: 'Bỏ thay đổi',
      cancelText: 'Tiếp tục sửa',
      onOk: () => {
        setDirty(false)
        action()
      }
    })
  }

  const isAdmin = me.capabilities.isAdmin
  const canEdit = isAdmin && Boolean(screens.md)
  const options = (classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))
  for (const h of me.homeroomClasses) {
    if (!options.some((o) => o.value === h.id)) options.push({ value: h.id, label: h.name })
  }
  const classLabel = options.find((o) => o.value === classId)?.label ?? ''

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {hasDataRouter && <NavBlocker when={dirty} />}
      <div data-guide="timetable.week">
        <Segmented
          aria-label="Chọn tuần"
          value={week}
          onChange={(v) => guard(() => setWeek(String(v)))}
          options={[
            { value: weeks.current, label: `Tuần này (${dayMonth(weeks.current)})` },
            { value: weeks.next, label: `Tuần sau (${dayMonth(weeks.next)})` }
          ]}
        />
      </div>
      {canEdit && (
        <Tabs
          activeKey={mode}
          onChange={(k) => guard(() => setMode(k as Mode))}
          items={[
            { key: 'view', label: 'Xem lịch' },
            {
              key: 'school',
              label: <span data-guide="timetable.school-tab">Sửa toàn trường</span>
            },
            { key: 'class', label: <span data-guide="timetable.class-tab">Sửa từng lớp</span> }
          ]}
        />
      )}
      {mode === 'school' && canEdit ? (
        <Suspense fallback={<Skeleton active />}>
          <SchoolTimetableEditor
            week={week}
            onDirtyChange={onDirtyChange}
            onInvalidWeek={resetWeek}
          />
        </Suspense>
      ) : (
        <>
          {isStudent ? (
            <Typography.Title level={4} style={{ margin: 0 }}>
              {`Lịch lớp ${data?.className ?? me.user.className ?? ''}`.trim()}
            </Typography.Title>
          ) : (
            <Select
              aria-label="Chọn lớp"
              style={{ minWidth: 160, width: 'fit-content' }}
              value={classId}
              options={options}
              onChange={(v: string) => guard(() => setPicked(v))}
              placeholder="Chọn lớp"
            />
          )}
          {isAdmin && !screens.md && (
            <Typography.Text type="secondary">
              Mở trên máy tính hoặc máy tính bảng để sửa lịch.
            </Typography.Text>
          )}
          {canEdit && mode === 'class' && classId ? (
            <Suspense fallback={<Skeleton active />}>
              <TimetableGridEditor
                classId={classId}
                className={String(classLabel)}
                week={week}
                onDirtyChange={onDirtyChange}
                onInvalidWeek={resetWeek}
              />
            </Suspense>
          ) : !enabled && !isStudent ? (
            <Empty description="Chưa có lớp" />
          ) : error && !data ? (
            <QueryErrorResult error={error} onRetry={() => void refetch()} />
          ) : isLoading || !data ? (
            <Skeleton active />
          ) : data.slots.length === 0 ? (
            <Empty description="Lớp này chưa có lịch" />
          ) : screens.md ? (
            <ViewTable data={data} />
          ) : (
            <DayList data={data} />
          )}
        </>
      )}
    </Space>
  )
}
