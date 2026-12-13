import { App as AntdApp, Form, Input, Select, Tag } from 'antd'
import { CheckOutlined, CloseOutlined } from '@ant-design/icons'
import { Role, ROLE_LABEL, type ApprovalUserDto, type Role as RoleT } from '@sotd/shared'
import { useApprovalUsers, useApproveUser, useRejectUser } from '../../api/approvals'
import { useClasses } from '../../api/classes'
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
import { formatVnDate } from '../../lib/format'

const DEFAULTS = { status: 'PENDING', q: '', role: '', classId: '' }

function placement(u: ApprovalUserDto): string {
  return u.role === 'STUDENT' ? (u.className ?? '') : '—'
}

export function ApprovalsTab() {
  const { message } = AntdApp.useApp()
  const t = useTableState(DEFAULTS)
  const { data, isLoading, error, refetch } = useApprovalUsers(t.params)
  const { data: classes = [] } = useClasses()
  const approve = useApproveUser()
  const reject = useRejectUser()
  const onError = (err: unknown) => void message.error(errorMessage(err))

  const columns: DataColumn<ApprovalUserDto>[] = [
    { title: 'Họ tên', dataIndex: 'fullName', key: 'fullName' },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    { title: 'Vai trò', key: 'role', render: (_v, u) => ROLE_LABEL[u.role] },
    { title: 'Lớp', key: 'placement', render: (_v, u) => placement(u) },
    {
      title: 'Ngày đăng ký',
      key: 'createdAt',
      render: (_v, u) => formatVnDate(u.createdAt)
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_v, u) =>
        u.status === 'REJECTED' ? (
          <Tag color="red">{u.rejectCount > 0 ? `Từ chối lần ${u.rejectCount}` : 'Bị từ chối'}</Tag>
        ) : (
          <Tag color="gold">Chờ duyệt</Tag>
        )
    }
  ]

  const actions: RowAction<ApprovalUserDto>[] = [
    {
      key: 'approve',
      label: 'Duyệt',
      icon: <CheckOutlined />,
      guide: 'manage.approve',
      onClick: (u) => approve.mutate(u.id, { onError })
    },
    {
      key: 'reject',
      label: 'Từ chối',
      icon: <CloseOutlined />,
      guide: 'manage.reject',
      danger: true,
      confirm: 'Từ chối tài khoản này?',
      hidden: (u) => u.status === 'REJECTED',
      onClick: (u) => reject.mutate(u.id, { onError })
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
              { value: 'REJECTED', label: 'Bị từ chối' }
            ]}
          />
        </Form.Item>
        <Form.Item name="q" label="Họ tên / email">
          <Input aria-label="Họ tên / email" allowClear />
        </Form.Item>
        <Form.Item name="role" label="Vai trò">
          <Select
            aria-label="Vai trò"
            allowClear
            options={[Role.STUDENT, Role.TEACHER, Role.STAFF].map((r: RoleT) => ({
              value: r,
              label: ROLE_LABEL[r]
            }))}
          />
        </Form.Item>
        <Form.Item name="classId" label="Lớp">
          <Select
            aria-label="Lớp"
            allowClear
            showSearch
            optionFilterProp="label"
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel exportHref={exportUrl('/approvals/users/export', t.filterParams)}>
        <DataTable<ApprovalUserDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(u) => u.id}
          columns={columns}
          actions={actions}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText={
            t.filters.status === 'REJECTED'
              ? 'Không có tài khoản nào bị từ chối'
              : 'Không có tài khoản nào chờ duyệt'
          }
          page={t.page}
          pageSize={t.pageSize}
          onPageChange={t.setPage}
        />
      </ResultPanel>
    </>
  )
}
