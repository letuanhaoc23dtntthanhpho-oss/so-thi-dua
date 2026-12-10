import { useState } from 'react'
import { Form, Input, Select, Tag } from 'antd'
import { EditOutlined, EyeOutlined } from '@ant-design/icons'
import { EvaluationSource, vnDayKey, weekStartOf, type EvaluationHistoryRowDto } from '@sotd/shared'
import { useScoringCategories } from '../../../../api/scoring-config'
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
import { formatScore } from '../../content/CriteriaSheet'
import { CriterionFilter } from '../CriterionFilter'
import { EvaluationDrawer } from './EvaluationDrawer'

interface HistoryFilters extends FilterValues {
  from?: string
  to?: string
  categoryId?: string
  classId?: string
  criterionId?: string
  q?: string
}

const isReminder = (r: EvaluationHistoryRowDto) => r.source === EvaluationSource.REMINDER
const classOf = (r: EvaluationHistoryRowDto) => r.className ?? ''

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
    categoryId: '',
    classId: '',
    criterionId: '',
    q: ''
  }
  const state = useTableState<HistoryFilters>(defaults)
  const list = useHistory(state.params)
  const classes = useClasses()
  const categoriesQ = useScoringCategories()
  const [openId, setOpenId] = useState<string | null>(null)

  const columns: DataColumn<EvaluationHistoryRowDto>[] = [
    { title: 'Thời gian', key: 'time', render: (_v, r) => formatVnDateTime(r.createdAt) },
    { title: 'Nội dung', dataIndex: 'categoryName', key: 'category' },
    { title: 'Đối tượng', dataIndex: 'targetName', key: 'target' },
    { title: 'Lớp', key: 'class', render: (_v, r) => classOf(r) },
    {
      title: 'Tiêu chí',
      key: 'criterion',
      render: (_v, r) => (isReminder(r) ? <Tag color="orange">Nhắc nhở</Tag> : r.criterionName)
    },
    {
      title: 'Điểm trừ',
      key: 'deduction',
      render: (_v, r) => (isReminder(r) ? '' : formatScore(r.deduction))
    },
    {
      title: 'Điểm',
      key: 'score',
      render: (_v, r) => (isReminder(r) ? '' : `${formatScore(r.score)}/${formatScore(r.maxScore)}`)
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
        <Form.Item name="categoryId" label="Nội dung chấm">
          <Select
            aria-label="Nội dung chấm"
            allowClear
            placeholder="Tất cả"
            options={(categoriesQ.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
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
        <CriterionFilter />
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
