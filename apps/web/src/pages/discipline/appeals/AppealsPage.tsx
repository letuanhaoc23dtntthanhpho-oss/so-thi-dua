import { Alert, Form, Input, Select, Tag } from 'antd'
import { CheckOutlined, CloseOutlined, EyeOutlined } from '@ant-design/icons'
import { Navigate, useSearchParams } from 'react-router'
import {
  APPEAL_OVERDUE_MS,
  APPEAL_STATUS_LABEL,
  APPEAL_SUBMITTER_LABEL,
  type AppealDto
} from '@sotd/shared'
import { useAppeals } from '../../../api/appeals'
import { useClasses } from '../../../api/classes'
import { useScoringCategories } from '../../../api/scoring-config'
import { useAuth } from '../../../auth/AuthProvider'
import {
  DayField,
  YesBox,
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../../components/table'
import { formatVnDateTime } from '../../../lib/format'
import { formatScore } from '../content/CriteriaSheet'
import { AppealDrawer } from './AppealDrawer'

interface AppealFilters extends FilterValues {
  status?: string
  categoryId?: string
  classId?: string
  from?: string
  to?: string
  q?: string
  overdue?: string
}

const DEFAULTS: AppealFilters = {
  status: 'OPEN',
  categoryId: '',
  classId: '',
  from: '',
  to: '',
  q: '',
  overdue: ''
}

const targetCell = (a: AppealDto) => a.evaluation.targetName
const scoreCell = (a: AppealDto) => {
  const base = `${formatScore(a.evaluation.score)}/${formatScore(a.evaluation.maxScore)}`
  return a.evaluation.score !== a.originalScore
    ? `${base} (lúc gửi ${formatScore(a.originalScore)})`
    : base
}
const dueText = (a: AppealDto) =>
  formatVnDateTime(new Date(Date.parse(a.createdAt) + APPEAL_OVERDUE_MS).toISOString())

function AppealsContent({ canResolve }: { canResolve: boolean }) {
  const [params, setParams] = useSearchParams()
  const state = useTableState<AppealFilters>(DEFAULTS)
  const list = useAppeals(state.params)
  const classes = useClasses()
  const categories = useScoringCategories()
  const openId = params.get('id')

  function open(id: string | null) {
    const next = new URLSearchParams(params)
    if (id) next.set('id', id)
    else next.delete('id')
    setParams(next, { replace: true })
  }

  const columns: DataColumn<AppealDto>[] = [
    { title: 'Ngày gửi', key: 'at', render: (_v, a) => formatVnDateTime(a.createdAt) },
    {
      title: 'Hạn xử lý',
      key: 'due',
      render: (_v, a) => (
        <span>
          {dueText(a)} {a.overdue && <Tag color="red">Quá hạn</Tag>}
        </span>
      )
    },
    { title: 'Lớp', dataIndex: 'className', key: 'class' },
    { title: 'Nội dung', key: 'category', render: (_v, a) => a.evaluation.categoryName },
    { title: 'Đối tượng', key: 'target', render: (_v, a) => targetCell(a) },
    { title: 'Tiêu chí', key: 'crit', render: (_v, a) => a.evaluation.criterionName },
    { title: 'Điểm', key: 'score', render: (_v, a) => scoreCell(a) },
    {
      title: 'Người gửi',
      key: 'sub',
      render: (_v, a) =>
        a.submitter.fullName === null
          ? APPEAL_SUBMITTER_LABEL[a.submitter.kind]
          : `${a.submitter.fullName} (${APPEAL_SUBMITTER_LABEL[a.submitter.kind]})`
    },
    { title: 'Lý do', dataIndex: 'reason', key: 'reason', ellipsis: true },
    { title: 'Trạng thái', key: 'status', render: (_v, a) => APPEAL_STATUS_LABEL[a.status] }
  ]

  const actions: RowAction<AppealDto>[] = [
    {
      key: 'view',
      label: 'Xem',
      icon: <EyeOutlined />,
      guide: 'appeals.row',
      onClick: (a) => open(a.id)
    },
    {
      key: 'accept',
      label: 'Duyệt',
      icon: <CheckOutlined />,
      onClick: (a) => open(a.id),
      hidden: (a) => !a.canResolve
    },
    {
      key: 'reject',
      label: 'Từ chối',
      icon: <CloseOutlined />,
      danger: true,
      onClick: (a) => open(a.id),
      hidden: (a) => !a.canResolve
    }
  ]

  return (
    <div>
      {!canResolve && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="Bạn chỉ xem được hàng đợi — Giáo viên phụ trách nề nếp xử lý đề nghị."
        />
      )}
      <SearchPanel<AppealFilters>
        guide="appeals.filter"
        initialValues={state.filters}
        defaultValues={DEFAULTS}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="status" label="Trạng thái">
          <Select
            options={[
              { value: 'OPEN', label: 'Đang mở' },
              { value: 'RESOLVED', label: 'Đã xử lý' },
              { value: 'ALL', label: 'Tất cả' }
            ]}
          />
        </Form.Item>
        <Form.Item name="categoryId" label="Nội dung chấm">
          <Select
            allowClear
            placeholder="Tất cả"
            options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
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
        <Form.Item name="from" label="Từ ngày">
          <DayField label="Từ ngày" />
        </Form.Item>
        <Form.Item name="to" label="Đến ngày">
          <DayField label="Đến ngày" />
        </Form.Item>
        <Form.Item name="q" label="Người gửi / đối tượng">
          <Input maxLength={100} allowClear />
        </Form.Item>
        <Form.Item name="overdue" label=" " colon={false}>
          <YesBox label="Chỉ quá hạn" />
        </Form.Item>
      </SearchPanel>
      <ResultPanel exportHref={exportUrl('/appeals/export', state.filterParams)}>
        <DataTable<AppealDto>
          rows={list.data?.items ?? []}
          total={list.data?.total ?? 0}
          rowKey={(a) => a.id}
          columns={columns}
          actions={actions}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          emptyText="Không có đề nghị nào phù hợp"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          cardTitle={(a) => `${a.evaluation.targetName} · ${a.className ?? ''}`}
        />
      </ResultPanel>
      <AppealDrawer id={openId} onClose={() => open(null)} />
    </div>
  )
}

export function AppealsPage() {
  const { me } = useAuth()
  if (!me) return null
  if (!me.capabilities.viewAppeals) return <Navigate to="/" replace />
  return <AppealsContent canResolve={me.capabilities.handleAppeals} />
}
