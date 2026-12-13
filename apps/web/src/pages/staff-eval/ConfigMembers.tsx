import { useState } from 'react'
import { App as AntdApp, Checkbox, Form, Input, Select, Switch } from 'antd'
import { EditOutlined } from '@ant-design/icons'
import { ROLE_LABEL, type StaffMemberDto } from '@sotd/shared'
import { StatusTag } from './StatusTag'
import { useSaveMember, useStaffEvalConfig, useStaffMembers } from '../../api/staff-eval'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../components/table'

interface Filters extends FilterValues {
  q?: string
  departmentId?: string
  positionId?: string
  missing?: string
}
const DEFAULTS: Filters = { q: '', departmentId: '', positionId: '', missing: '' }

/** Gán tổ, vị trí cho từng người; nhập Excel. */
export function ConfigMembers() {
  const { message } = AntdApp.useApp()
  const state = useTableState<Filters>(DEFAULTS)
  const table = useStaffMembers(state.params)
  const config = useStaffEvalConfig()
  const save = useSaveMember()
  const [editing, setEditing] = useState<StaffMemberDto | null>(null)
  const deps = (config.data?.departments ?? []).map((d) => ({ value: d.id, label: d.name }))
  const poss = (config.data?.positions ?? []).map((p) => ({ value: p.id, label: p.name }))

  const columns: DataColumn<StaffMemberDto>[] = [
    { title: 'Họ tên', dataIndex: 'fullName', key: 'fullName' },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    { title: 'Vai trò', key: 'role', render: (_v, m) => ROLE_LABEL[m.role] },
    {
      title: 'Tổ',
      key: 'dep',
      render: (_v, m) => m.departmentName ?? <StatusTag tone="warning">Chưa có tổ</StatusTag>
    },
    {
      title: 'Vị trí việc làm',
      key: 'pos',
      render: (_v, m) => m.positionName ?? <StatusTag tone="warning">Chưa có vị trí</StatusTag>
    },
    { title: 'Hợp đồng', key: 'contract', render: (_v, m) => (m.isContract ? 'Có' : '–') }
  ]
  const actions: RowAction<StaffMemberDto>[] = [
    { key: 'edit', label: 'Gán tổ và vị trí', icon: <EditOutlined />, onClick: setEditing }
  ]
  return (
    <div>
      <SearchPanel<Filters>
        initialValues={state.filters}
        defaultValues={DEFAULTS}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="q" label="Họ tên / email">
          <Input maxLength={100} allowClear />
        </Form.Item>
        <Form.Item name="departmentId" label="Tổ">
          <Select allowClear options={deps} placeholder="Tất cả" />
        </Form.Item>
        <Form.Item name="positionId" label="Vị trí">
          <Select allowClear options={poss} placeholder="Tất cả" />
        </Form.Item>
        <Form.Item
          name="missing"
          label="Chưa đủ hồ sơ"
          valuePropName="checked"
          getValueProps={(v) => ({ checked: v === '1' })}
          normalize={(v: boolean) => (v ? '1' : '')}
        >
          <Checkbox>Chưa có tổ hoặc vị trí</Checkbox>
        </Form.Item>
      </SearchPanel>
      <ResultPanel extra={<ImportButton kind="staffMembers" title="Nhập Excel nhân sự" />}>
        <DataTable<StaffMemberDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(m) => m.userId}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Không có nhân sự phù hợp"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          cardTitle={(m) => <strong>{m.fullName}</strong>}
        />
      </ResultPanel>
      <FormModal<{ departmentId: string | null; positionId: string | null; isContract: boolean }>
        open={editing !== null}
        title={`Gán tổ và vị trí: ${editing?.fullName ?? ''}`}
        initialValues={{
          departmentId: editing?.departmentId ?? null,
          positionId: editing?.positionId ?? null,
          isContract: editing?.isContract ?? false
        }}
        onCancel={() => setEditing(null)}
        onSubmit={async (v) => {
          if (!editing) return
          await save.mutateAsync({
            userId: editing.userId,
            body: {
              departmentId: v.departmentId ?? null,
              positionId: v.positionId ?? null,
              isContract: !!v.isContract
            }
          })
          void message.success('Đã lưu')
          setEditing(null)
        }}
      >
        <Form.Item name="departmentId" label="Tổ">
          <Select allowClear options={deps} placeholder="Chưa có tổ" />
        </Form.Item>
        <Form.Item name="positionId" label="Vị trí việc làm">
          <Select allowClear options={poss} placeholder="Chưa có vị trí" />
        </Form.Item>
        <Form.Item name="isContract" label="Hợp đồng lao động" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </div>
  )
}
