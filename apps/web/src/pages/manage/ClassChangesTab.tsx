import { App as AntdApp, Form, Input, Select, Tag } from 'antd'
import { CheckOutlined, CloseOutlined } from '@ant-design/icons'
import type { ClassChangeDto } from '@sotd/shared'
import { useClasses } from '../../api/classes'
import { useClassChanges, useDecideClassChange } from '../../api/class-change'
import {
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type RowAction
} from '../../components/table'
import { errorMessage } from '../../lib/errors'

const DEFAULTS = { status: 'PENDING', q: '', fromClassId: '', toClassId: '' }

const STATUS_TAG = {
  PENDING: { color: 'gold', label: 'Chờ duyệt' },
  APPROVED: { color: 'green', label: 'Đã duyệt' },
  REJECTED: { color: 'red', label: 'Từ chối' }
} as const

export function ClassChangesTab() {
  const { message } = AntdApp.useApp()
  const t = useTableState(DEFAULTS)
  const { data, isLoading, error, refetch } = useClassChanges(t.params)
  const { data: classes = [] } = useClasses()
  const decide = useDecideClassChange()
  const classOptions = classes.map((c) => ({ value: c.id, label: c.name }))

  const act = (id: string, action: 'approve' | 'reject') =>
    decide.mutate({ id, action }, { onError: (err) => void message.error(errorMessage(err)) })

  const columns: DataColumn<ClassChangeDto>[] = [
    { title: 'Học sinh', key: 'student', render: (_v, c) => c.student.fullName },
    { title: 'Email', key: 'email', render: (_v, c) => c.student.email },
    { title: 'Lớp hiện tại', key: 'from', render: (_v, c) => c.fromClass?.name ?? '—' },
    { title: 'Lớp xin chuyển', key: 'to', render: (_v, c) => c.toClass.name },
    {
      title: 'Ngày gửi',
      key: 'createdAt',
      render: (_v, c) => new Date(c.createdAt).toLocaleDateString('vi-VN')
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_v, c) => <Tag color={STATUS_TAG[c.status].color}>{STATUS_TAG[c.status].label}</Tag>
    }
  ]

  const actions: RowAction<ClassChangeDto>[] = [
    {
      key: 'approve',
      label: 'Duyệt',
      icon: <CheckOutlined />,
      hidden: (c) => c.status !== 'PENDING',
      disabled: () => decide.isPending,
      onClick: (c) => act(c.id, 'approve')
    },
    {
      key: 'reject',
      label: 'Từ chối',
      icon: <CloseOutlined />,
      danger: true,
      confirm: 'Từ chối yêu cầu đổi lớp này?',
      hidden: (c) => c.status !== 'PENDING',
      disabled: () => decide.isPending,
      onClick: (c) => act(c.id, 'reject')
    }
  ]

  return (
    <>
      <SearchPanel
        initialValues={t.filters}
        defaultValues={DEFAULTS}
        onSearch={t.apply}
        onReset={t.reset}
      >
        <Form.Item name="status" label="Trạng thái">
          <Select
            aria-label="Trạng thái"
            options={[
              { value: 'PENDING', label: 'Chờ duyệt' },
              { value: 'APPROVED', label: 'Đã duyệt' },
              { value: 'REJECTED', label: 'Từ chối' }
            ]}
          />
        </Form.Item>
        <Form.Item name="q" label="Học sinh">
          <Input aria-label="Học sinh" allowClear placeholder="Họ tên hoặc email" />
        </Form.Item>
        <Form.Item name="fromClassId" label="Lớp hiện tại">
          <Select
            aria-label="Lớp hiện tại"
            allowClear
            showSearch
            optionFilterProp="label"
            options={classOptions}
          />
        </Form.Item>
        <Form.Item name="toClassId" label="Lớp xin chuyển">
          <Select
            aria-label="Lớp xin chuyển"
            allowClear
            showSearch
            optionFilterProp="label"
            options={classOptions}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel exportHref={exportUrl('/approvals/class-changes/export', t.filterParams)}>
        <DataTable<ClassChangeDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(c) => c.id}
          columns={columns}
          actions={actions}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText="Không có yêu cầu đổi lớp nào"
          page={t.page}
          pageSize={t.pageSize}
          onPageChange={t.setPage}
        />
      </ResultPanel>
    </>
  )
}
