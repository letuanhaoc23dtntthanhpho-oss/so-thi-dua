import { useState } from 'react'
import { Form, Input, Select, Tag } from 'antd'
import { EditOutlined, EyeOutlined } from '@ant-design/icons'
import {
  EvaluationSource,
  SCORING_TAB_LABEL,
  ScoringTab,
  vnDayKey,
  weekStartOf,
  type EvaluationHistoryRowDto
} from '@sotd/shared'
import { useCriteria } from '../../../../api/criteria'
import { useClasses } from '../../../../api/classes'
import { useHistory } from '../../../../api/scoring'
import {
  DayField,
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../../../components/table'
import { formatVnDateTime } from '../../../../lib/format'
import { EvaluationDrawer } from './EvaluationDrawer'

interface HistoryFilters extends FilterValues {
  from?: string
  to?: string
  tab?: string
  classId?: string
  criterionId?: string
  q?: string
}

const TAB_OPTIONS = Object.values(ScoringTab).map((t) => ({
  value: t,
  label: SCORING_TAB_LABEL[t]
}))

const isReminder = (r: EvaluationHistoryRowDto) => r.source === EvaluationSource.REMINDER
const classOf = (r: EvaluationHistoryRowDto) =>
  r.className ?? (r.tab === ScoringTab.CLASS ? r.targetName : '')

function statusOf(r: EvaluationHistoryRowDto) {
  if (r.openAppeal) return <Tag color="gold">Đang đề nghị</Tag>
  if (r.adjustedByAppeal) return <Tag color="purple">Đã chỉnh theo đề nghị</Tag>
  return null
}

/** Lịch sử = các lượt do chính mình chấm (D-83). */
export function HistoryTab() {
  const today = vnDayKey(new Date())
  const defaults: HistoryFilters = {
    from: weekStartOf(today),
    to: today,
    tab: '',
    classId: '',
    criterionId: '',
    q: ''
  }
  const state = useTableState<HistoryFilters>(defaults)
  const list = useHistory(state.params)
  const classes = useClasses()
  const dorm = useCriteria(ScoringTab.DORM)
  const area = useCriteria(ScoringTab.AREA)
  const cls = useCriteria(ScoringTab.CLASS)
  const [openId, setOpenId] = useState<string | null>(null)

  const criterionOptions = [...(dorm.data ?? []), ...(area.data ?? []), ...(cls.data ?? [])].map(
    (c) => ({ value: c.id, label: `${SCORING_TAB_LABEL[c.tab]} · ${c.name}` })
  )

  const columns: DataColumn<EvaluationHistoryRowDto>[] = [
    { title: 'Thời gian', key: 'time', render: (_v, r) => formatVnDateTime(r.createdAt) },
    { title: 'Mục', key: 'tab', render: (_v, r) => SCORING_TAB_LABEL[r.tab] },
    { title: 'Đối tượng', dataIndex: 'targetName', key: 'target' },
    { title: 'Lớp', key: 'class', render: (_v, r) => classOf(r) },
    {
      title: 'Tiêu chí',
      key: 'criterion',
      render: (_v, r) => (isReminder(r) ? <Tag color="orange">Nhắc nhở</Tag> : r.criterionName)
    },
    {
      title: 'Điểm',
      key: 'score',
      render: (_v, r) => (isReminder(r) ? '' : `${r.score}/${r.maxScore}`)
    },
    { title: 'Ghi chú', dataIndex: 'note', key: 'note', ellipsis: true },
    { title: 'Ảnh', dataIndex: 'photoCount', key: 'photos' },
    { title: 'Trạng thái', key: 'status', render: (_v, r) => statusOf(r) }
  ]

  const actions: RowAction<EvaluationHistoryRowDto>[] = [
    { key: 'view', label: 'Xem', icon: <EyeOutlined />, onClick: (r) => setOpenId(r.id) },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      onClick: (r) => setOpenId(r.id),
      hidden: (r) => !r.canEdit
    }
  ]

  return (
    <div>
      <SearchPanel<HistoryFilters>
        initialValues={state.filters}
        defaultValues={defaults}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="from" label="Từ ngày">
          <DayField label="Từ ngày" />
        </Form.Item>
        <Form.Item name="to" label="Đến ngày">
          <DayField label="Đến ngày" />
        </Form.Item>
        <Form.Item name="tab" label="Mục">
          <Select allowClear placeholder="Tất cả" options={TAB_OPTIONS} />
        </Form.Item>
        <Form.Item name="classId" label="Lớp">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tất cả"
            options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
        <Form.Item name="criterionId" label="Tiêu chí">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tất cả"
            options={criterionOptions}
          />
        </Form.Item>
        <Form.Item name="q" label="Đối tượng">
          <Input maxLength={100} allowClear placeholder="Phòng, khu vực hoặc lớp" />
        </Form.Item>
      </SearchPanel>
      <ResultPanel exportHref={exportUrl('/scoring/history/export', state.filterParams)}>
        <DataTable<EvaluationHistoryRowDto>
          rows={list.data?.items ?? []}
          total={list.data?.total ?? 0}
          rowKey={(r) => r.id}
          columns={columns}
          actions={actions}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          emptyText="Không có lượt chấm nào phù hợp"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          cardTitle={(r) => `${r.targetName} · ${formatVnDateTime(r.createdAt)}`}
        />
      </ResultPanel>
      <EvaluationDrawer id={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}
