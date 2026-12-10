import { useState } from 'react'
import { App as AntdApp, Form, Input, Select, Tag } from 'antd'
import { UserDeleteOutlined } from '@ant-design/icons'
import type { DepartmentMemberDto } from '@sotd/shared'
import {
  useAddMember,
  useMyDepartmentMembers,
  useRemoveMember,
  useTeachers
} from '../../api/departments'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type RowAction
} from '../../components/table'
import { errorMessage } from '../../lib/errors'

const DEFAULTS = { q: '' }

export function MyDepartmentTab() {
  const { message } = AntdApp.useApp()
  const t = useTableState(DEFAULTS)
  const { data, isLoading, error, refetch } = useMyDepartmentMembers(t.params)
  const deptId = data?.departmentId ?? ''
  const [adding, setAdding] = useState(false)
  const { data: teachers = [] } = useTeachers({ department: 'none' })
  const add = useAddMember(deptId)
  const remove = useRemoveMember(deptId)

  const columns: DataColumn<DepartmentMemberDto>[] = [
    {
      title: 'Họ tên',
      key: 'fullName',
      render: (_v, m) => (
        <>
          {m.fullName} {m.isLeader && <Tag color="blue">Tổ trưởng</Tag>}
        </>
      )
    },
    { title: 'Email', dataIndex: 'email', key: 'email' }
  ]

  const actions: RowAction<DepartmentMemberDto>[] = [
    {
      key: 'remove',
      label: 'Bỏ khỏi Tổ',
      icon: <UserDeleteOutlined />,
      danger: true,
      confirm: 'Bỏ giáo viên này khỏi Tổ?',
      hidden: (m) => m.isLeader,
      onClick: (m) =>
        remove.mutate(m.id, { onError: (err) => void message.error(errorMessage(err)) })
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
        <Form.Item name="q" label="Họ tên / email">
          <Input aria-label="Họ tên / email" allowClear />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={deptId ? <ImportButton kind="members" title="Nhập Excel thành viên Tổ" /> : null}
        onAdd={deptId ? () => setAdding(true) : undefined}
        exportHref={exportUrl('/departments/mine/members/export', t.filterParams)}
      >
        <DataTable<DepartmentMemberDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(m) => m.id}
          columns={columns}
          actions={actions}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText="Không có thành viên nào"
          page={t.page}
          pageSize={t.pageSize}
          onPageChange={t.setPage}
        />
      </ResultPanel>
      <FormModal<{ userId: string }>
        open={adding}
        title="Thêm giáo viên vào Tổ"
        onCancel={() => setAdding(false)}
        onSubmit={async ({ userId }) => {
          await add.mutateAsync(userId)
          setAdding(false)
        }}
      >
        <Form.Item
          name="userId"
          label="Giáo viên"
          rules={[{ required: true, message: 'Vui lòng chọn giáo viên' }]}
        >
          <Select
            showSearch
            aria-label="Giáo viên"
            placeholder="Tìm giáo viên chưa có Tổ"
            optionFilterProp="label"
            options={teachers.map((x) => ({ value: x.id, label: `${x.fullName} — ${x.email}` }))}
          />
        </Form.Item>
      </FormModal>
    </>
  )
}
