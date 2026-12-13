import type { ReactNode } from 'react'
import { Button, Card, Grid, Input, Space, Table, Typography, theme } from 'antd'
import type { StaffEvalTaskDto, StaffEvalTaskResult } from '@sotd/shared'
import { QtyInput } from './QtyInput'
import { StatusTag } from './StatusTag'
import { fmt } from './format'
import { emptyTask, isHttpUrl, p100Of, q100Of, r2, taskErrors, type TaskDraft } from './draft'

export interface TaskTableProps {
  tasks: readonly StaffEvalTaskDto[]
  drafts: Record<string, TaskDraft>
  onChange?(taskId: string, patch: Partial<TaskDraft>, bad?: [field: string, bad: boolean]): void
  readOnly?: boolean
  /** Kết quả chặng trước để so; ô khác được tô. */
  compare?: {
    label: string
    results: Record<string, StaffEvalTaskResult>
    diff: ReadonlySet<string>
  }
}

const blank: TaskDraft = emptyTask()

type Kind = 'q' | 'p'
const KIND = {
  q: { name: 'chất lượng', open: 'Có sai sót', close: 'Bỏ sai sót' },
  p: { name: 'tiến độ', open: 'Chậm hạn', close: 'Bỏ chậm hạn' }
} as const

function LevelCell({
  kind,
  task,
  draft,
  readOnly,
  onChange
}: {
  kind: Kind
  task: StaffEvalTaskDto
  draft: TaskDraft
  readOnly?: boolean
  onChange?: TaskTableProps['onChange']
}) {
  const full = kind === 'q' ? q100Of(draft) : p100Of(draft)
  const open = kind === 'q' ? draft.qOpen : draft.pOpen
  const err = taskErrors(draft)[kind]
  const keys = (kind === 'q' ? ['q75', 'q50', 'q25'] : ['p75', 'p50', 'p25']) as
    ['q75', 'q50', 'q25'] | ['p75', 'p50', 'p25']
  const shown = open || keys.some((k) => draft[k] > 0)
  const set = (patch: Partial<TaskDraft>) => onChange?.(task.id, patch)
  if (readOnly) {
    // Chỉ đọc: chữ bình thường, chỉ các mức khác 0 (không có ô nhập bị mờ).
    const rest = keys.filter((k) => draft[k] > 0).map((k) => ` · ${k.slice(1)}%: ${fmt(draft[k])}`)
    return (
      <div>
        Đạt 100%: <strong>{fmt(full)}</strong>
        {rest.join('')}
      </div>
    )
  }
  return (
    <div>
      <div>
        Đạt 100%: <strong>{fmt(full)}</strong>
      </div>
      {shown && (
        <Space size={4} wrap style={{ marginTop: 4 }}>
          {keys.map((k) => (
            <QtyInput
              key={k}
              small
              width={104}
              disabled={readOnly}
              suffix={`${k.slice(1)}%`}
              label={`Số việc ${KIND[kind].name} ${k.slice(1)}%: ${task.name}`}
              value={draft[k]}
              invalid={!!err}
              onChange={(v, bad) =>
                onChange?.(task.id, { [k]: v ?? 0 } as Partial<TaskDraft>, [k, bad])
              }
            />
          ))}
        </Space>
      )}
      {!readOnly && (
        <div>
          {shown ? (
            <Button
              type="link"
              size="small"
              style={{ padding: 0 }}
              aria-label={`${KIND[kind].close}: ${task.name}`}
              onClick={() =>
                // Bỏ luôn cờ ô sai của các mức này (chữ sai đã bỏ cùng ô).
                set({
                  ...(kind === 'q'
                    ? { qOpen: false, q75: 0, q50: 0, q25: 0 }
                    : { pOpen: false, p75: 0, p50: 0, p25: 0 }),
                  bad: draft.bad.filter((f) => !(keys as readonly string[]).includes(f))
                })
              }
            >
              {KIND[kind].close}
            </Button>
          ) : (
            <Button
              type="link"
              size="small"
              style={{ padding: 0 }}
              aria-label={`${KIND[kind].open}: ${task.name}`}
              onClick={() => set(kind === 'q' ? { qOpen: true } : { pOpen: true })}
            >
              {KIND[kind].open}
            </Button>
          )}
        </div>
      )}
      {err && (
        <Typography.Text type="danger" role="alert" style={{ fontSize: 12 }}>
          {err}
        </Typography.Text>
      )}
    </div>
  )
}

function DoneCell({
  task,
  draft,
  readOnly,
  onChange
}: {
  task: StaffEvalTaskDto
  draft: TaskDraft
  readOnly?: boolean
  onChange?: TaskTableProps['onChange']
}) {
  if (readOnly) return <strong>{fmt(draft.done)}</strong>
  return (
    <QtyInput
      width={120}
      suffix={task.unit}
      placeholder="Nhập số"
      label={`Hoàn thành: ${task.name}`}
      value={draft.done}
      onChange={(v, bad) => onChange?.(task.id, { done: v }, ['done', bad])}
    />
  )
}

function EvidenceCell({
  task,
  draft,
  readOnly,
  onChange
}: {
  task: StaffEvalTaskDto
  draft: TaskDraft
  readOnly?: boolean
  onChange?: TaskTableProps['onChange']
}) {
  if (readOnly)
    return draft.evidenceUrl && isHttpUrl(draft.evidenceUrl) ? (
      <a href={draft.evidenceUrl} target="_blank" rel="noopener noreferrer">
        Mở minh chứng
      </a>
    ) : (
      <>–</>
    )
  const bad = !isHttpUrl(draft.evidenceUrl)
  return (
    <div>
      <Input
        placeholder="https://…"
        aria-label={`Link minh chứng: ${task.name}`}
        maxLength={1000}
        status={bad ? 'error' : undefined}
        value={draft.evidenceUrl}
        onChange={(e) => onChange?.(task.id, { evidenceUrl: e.target.value })}
      />
      {bad && (
        <Typography.Text type="danger" role="alert" style={{ fontSize: 12 }}>
          Link phải bắt đầu bằng http:// hoặc https://
        </Typography.Text>
      )}
    </div>
  )
}

const converted = (task: StaffEvalTaskDto, draft: TaskDraft) => (
  <div style={{ fontSize: 12 }}>
    <div>Hệ số {fmt(task.coefficient)}</div>
    <div>Giao: {fmt(r2(task.assigned * task.coefficient))}</div>
    <div>Xong: {fmt(draft.done === null ? null : r2(draft.done * task.coefficient), '0')}</div>
  </div>
)

function CompareLine({
  task,
  compare
}: {
  task: StaffEvalTaskDto
  compare: NonNullable<TaskTableProps['compare']>
}) {
  const r = compare.results[task.id]
  const different = compare.diff.has(task.id)
  return (
    <StatusTag
      tone={different ? 'warning' : undefined}
      style={{ whiteSpace: 'normal', marginTop: 4 }}
    >
      {compare.label}:{' '}
      {r
        ? `xong ${fmt(r.done)}; chất lượng ${fmt(r.q100)}/${fmt(r.q75)}/${fmt(r.q50)}/${fmt(r.q25)}; tiến độ ${fmt(r.p100)}/${fmt(r.p75)}/${fmt(r.p50)}/${fmt(r.p25)}`
        : 'chưa có'}
    </StatusTag>
  )
}

/**
 * Bảng việc được giao (Phần II). Người dùng nhập số thật; "đạt 100%" tự bằng số hoàn thành trừ các
 * mức thấp. Từ md trở lên là bảng, điện thoại là thẻ từng việc (không cuộn ngang).
 */
export function TaskTable(props: TaskTableProps) {
  const { tasks, drafts, readOnly, onChange, compare } = props
  const screens = Grid.useBreakpoint()
  const { token } = theme.useToken()
  const draftOf = (t: StaffEvalTaskDto) => drafts[t.id] ?? blank
  const totalAssigned = r2(tasks.reduce((s, t) => s + t.assigned * t.coefficient, 0))
  const totalDone = r2(tasks.reduce((s, t) => s + (draftOf(t).done ?? 0) * t.coefficient, 0))
  const summary = (
    <Typography.Text>
      Tổng quy đổi: được giao <strong>{fmt(totalAssigned)}</strong>, hoàn thành{' '}
      <strong>{fmt(totalDone)}</strong>
    </Typography.Text>
  )
  const diffStyle = (t: StaffEvalTaskDto) =>
    compare?.diff.has(t.id) ? { background: token.colorWarningBg } : undefined

  if (!screens.md) {
    return (
      <Space direction="vertical" size={8} style={{ width: '100%' }}>
        {tasks.map((t) => {
          const d = draftOf(t)
          const row = (label: string, node: ReactNode) => (
            <div style={{ marginTop: 8 }}>
              <div style={{ color: token.colorTextSecondary, fontSize: 12 }}>{label}</div>
              {node}
            </div>
          )
          return (
            <Card
              key={t.id}
              size="small"
              data-testid="task-card"
              style={{ ...diffStyle(t), overflowWrap: 'anywhere' }}
              title={<span style={{ whiteSpace: 'normal' }}>{t.name}</span>}
            >
              <div>
                Được giao: <strong>{fmt(t.assigned)}</strong> {t.unit}
              </div>
              {row(
                'Hoàn thành',
                <DoneCell task={t} draft={d} readOnly={readOnly} onChange={onChange} />
              )}
              {row(
                'Chất lượng',
                <LevelCell kind="q" task={t} draft={d} readOnly={readOnly} onChange={onChange} />
              )}
              {row(
                'Tiến độ',
                <LevelCell kind="p" task={t} draft={d} readOnly={readOnly} onChange={onChange} />
              )}
              {row('Quy đổi', converted(t, d))}
              {row(
                'Minh chứng',
                <EvidenceCell task={t} draft={d} readOnly={readOnly} onChange={onChange} />
              )}
              {compare && <CompareLine task={t} compare={compare} />}
            </Card>
          )
        })}
        {summary}
      </Space>
    )
  }

  return (
    <Table<StaffEvalTaskDto>
      size="small"
      bordered
      pagination={false}
      dataSource={[...tasks]}
      rowKey="id"
      scroll={{ x: 'max-content' }}
      onRow={(t) => ({ style: diffStyle(t) })}
      footer={() => summary}
      columns={[
        {
          title: 'Việc được giao',
          key: 'name',
          width: 200,
          render: (_v, t) => (
            <div>
              <div>{t.name}</div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {t.section}
              </Typography.Text>
              {compare && (
                <div>
                  <CompareLine task={t} compare={compare} />
                </div>
              )}
            </div>
          )
        },
        {
          title: 'Được giao',
          key: 'assigned',
          align: 'right',
          render: (_v, t) => `${fmt(t.assigned)} ${t.unit}`
        },
        {
          title: 'Hoàn thành',
          key: 'done',
          render: (_v, t) => (
            <DoneCell task={t} draft={draftOf(t)} readOnly={readOnly} onChange={onChange} />
          )
        },
        {
          title: 'Chất lượng',
          key: 'q',
          width: 180,
          render: (_v, t) => (
            <LevelCell
              kind="q"
              task={t}
              draft={draftOf(t)}
              readOnly={readOnly}
              onChange={onChange}
            />
          )
        },
        {
          title: 'Tiến độ',
          key: 'p',
          width: 180,
          render: (_v, t) => (
            <LevelCell
              kind="p"
              task={t}
              draft={draftOf(t)}
              readOnly={readOnly}
              onChange={onChange}
            />
          )
        },
        { title: 'Quy đổi', key: 'conv', render: (_v, t) => converted(t, draftOf(t)) },
        {
          title: 'Minh chứng',
          key: 'ev',
          width: 160,
          render: (_v, t) => (
            <EvidenceCell task={t} draft={draftOf(t)} readOnly={readOnly} onChange={onChange} />
          )
        }
      ]}
    />
  )
}
