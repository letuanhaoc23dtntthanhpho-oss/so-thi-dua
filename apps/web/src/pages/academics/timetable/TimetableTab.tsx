import { useState } from 'react'
import { Button, Empty, Grid, Segmented, Select, Skeleton, Space, Typography } from 'antd'
import {
  DAY_SESSION_LABEL,
  TIMETABLE_DAYS,
  TIMETABLE_GRID_ROWS,
  dayOfWeekLabel,
  vnDayKey,
  type TimetableDto,
  type TimetableSlotDto
} from '@sotd/shared'
import { useClasses } from '../../../api/classes'
import { useTimetable } from '../../../api/timetable'
import { useAuth } from '../../../auth/AuthProvider'
import { QueryErrorResult } from '../../../components/QueryState'
import { TimetableGridEditor } from './TimetableGridEditor'

/** Thứ hôm nay theo giờ VN (2..7); Chủ nhật ⇒ Thứ 2. */
function todayDayOfWeek(): number {
  const d = new Date(`${vnDayKey(new Date())}T00:00:00Z`).getUTCDay()
  return d === 0 ? 2 : d + 1
}

function slotAt(slots: TimetableSlotDto[], day: number, row: number): TimetableSlotDto | undefined {
  const r = TIMETABLE_GRID_ROWS[row]
  return slots.find((s) => s.dayOfWeek === day && s.session === r?.session && s.period === r.period)
}

function ViewTable({ data }: { data: TimetableDto }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }} aria-label="Lịch lớp">
        <thead>
          <tr>
            <th style={th}>Buổi</th>
            <th style={th}>Tiết</th>
            {TIMETABLE_DAYS.map((d) => (
              <th key={d} style={th}>
                {dayOfWeekLabel(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TIMETABLE_GRID_ROWS.map((r, i) => (
            <tr key={`${r.session}${r.period}`}>
              <td style={td}>{DAY_SESSION_LABEL[r.session]}</td>
              <td style={td}>{r.period}</td>
              {TIMETABLE_DAYS.map((d) => {
                const s = slotAt(data.slots, d, i)
                return (
                  <td key={d} style={td}>
                    {s && (
                      <>
                        <div>{s.subject}</div>
                        {s.teacherName && (
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            {s.teacherName}
                          </Typography.Text>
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
  )
}

const th = { border: '1px solid #d9d9d9', padding: 6, background: '#fafafa' } as const
const td = { border: '1px solid #d9d9d9', padding: 6, verticalAlign: 'top' } as const

function DayList({ data }: { data: TimetableDto }) {
  const [day, setDay] = useState<number>(todayDayOfWeek())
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
            <li key={`${r.session}${r.period}`} style={{ padding: '6px 0' }}>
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
  const screens = Grid.useBreakpoint()
  const isStudent = me?.user.role === 'STUDENT'
  const classes = useClasses(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  const classId = isStudent
    ? null
    : (picked ?? me?.homeroomClasses[0]?.id ?? classes.data?.[0]?.id ?? null)
  const enabled = Boolean(me) && (isStudent || classId !== null)
  const { data, isLoading, error, refetch } = useTimetable(classId, enabled)
  if (!me) return null

  const canEdit = me.capabilities.isAdmin
  const options = (classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))
  for (const h of me.homeroomClasses) {
    if (!options.some((o) => o.value === h.id)) options.push({ value: h.id, label: h.name })
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {isStudent ? (
        <Typography.Title level={4} style={{ margin: 0 }}>
          {`Lịch lớp ${data?.className ?? me.user.className ?? ''}`.trim()}
        </Typography.Title>
      ) : (
        <Space wrap>
          <Select
            aria-label="Chọn lớp"
            style={{ minWidth: 160 }}
            value={classId}
            disabled={editing}
            options={options}
            onChange={(v: string) => setPicked(v)}
            placeholder="Chọn lớp"
          />
          {canEdit && screens.md && !editing && data && (
            <Button onClick={() => setEditing(true)}>Sửa lịch</Button>
          )}
        </Space>
      )}
      {!isStudent && canEdit && !screens.md && (
        <Typography.Text type="secondary">
          Mở trên máy tính hoặc máy tính bảng để sửa lịch.
        </Typography.Text>
      )}
      {!enabled && !isStudent ? (
        <Empty description="Chưa có lớp" />
      ) : error && !data ? (
        <QueryErrorResult error={error} onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <Skeleton active />
      ) : data.slots.length === 0 && !editing ? (
        <Empty description="Lớp này chưa có lịch" />
      ) : editing && screens.md ? (
        <TimetableGridEditor
          classId={data.classId}
          className={data.className}
          slots={data.slots}
          onDone={() => setEditing(false)}
        />
      ) : screens.md ? (
        <ViewTable data={data} />
      ) : (
        <DayList data={data} />
      )}
    </Space>
  )
}
