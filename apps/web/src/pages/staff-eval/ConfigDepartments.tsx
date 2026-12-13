import { useState } from 'react'
import { App as AntdApp, Card, Form, Input, List } from 'antd'
import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Role, type DepartmentDto } from '@sotd/shared'
import { useDeleteDepartment, useSaveDepartment, useStaffEvalConfig } from '../../api/staff-eval'
import { DataTable, FormModal, ResultPanel, type DataColumn } from '../../components/table'
import { errorMessage } from '../../lib/errors'
import { formatVnDateTime } from '../../lib/format'
import { PersonSelect } from './PersonSelect'

type Values = { name: string; leadId: string | null; overseerId: string | null }

export function ConfigDepartments() {
  const { message } = AntdApp.useApp()
  const q = useStaffEvalConfig()
  const save = useSaveDepartment()
  const del = useDeleteDepartment()
  const [editing, setEditing] = useState<DepartmentDto | 'new' | null>(null)
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const cur = editing === 'new' ? null : editing
  const columns: DataColumn<DepartmentDto>[] = [
    { title: 'Tên tổ', dataIndex: 'name', key: 'name' },
    { title: 'Tổ trưởng', key: 'lead', render: (_v, d) => d.lead?.fullName ?? '–' },
    { title: 'PHT phụ trách', key: 'ov', render: (_v, d) => d.overseer?.fullName ?? '–' },
    { title: 'Số người', dataIndex: 'memberCount', key: 'n', align: 'right' }
  ]
  return (
    <>
      <ResultPanel title="Danh sách tổ" onAdd={() => setEditing('new')}>
        <DataTable<DepartmentDto>
          rows={q.data?.departments ?? []}
          rowKey={(d) => d.id}
          columns={columns}
          loading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          emptyText="Chưa có tổ nào"
          page={paging.page}
          pageSize={paging.pageSize}
          onPageChange={(page, pageSize) => setPaging({ page, pageSize })}
          cardTitle={(d) => <strong>{d.name}</strong>}
          actions={[
            { key: 'edit', label: 'Sửa tổ', icon: <EditOutlined />, onClick: setEditing },
            {
              key: 'del',
              label: 'Xóa tổ',
              icon: <DeleteOutlined />,
              danger: true,
              confirm: 'Xóa tổ này? Tổ còn người thì không xóa được.',
              onClick: (d) =>
                del.mutate(d.id, { onError: (e) => void message.error(errorMessage(e)) })
            }
          ]}
        />
        <FormModal<Values>
          open={editing !== null}
          title={cur ? 'Sửa tổ' : 'Thêm tổ'}
          initialValues={{
            name: cur?.name ?? '',
            leadId: cur?.lead?.id ?? null,
            overseerId: cur?.overseer?.id ?? null
          }}
          onCancel={() => setEditing(null)}
          onSubmit={async (v) => {
            await save.mutateAsync({
              id: cur?.id,
              body: {
                name: v.name.trim(),
                leadId: v.leadId ?? null,
                overseerId: v.overseerId ?? null
              }
            })
            setEditing(null)
          }}
        >
          <Form.Item
            name="name"
            label="Tên tổ"
            rules={[{ required: true, message: 'Vui lòng nhập tên tổ' }]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="leadId" label="Tổ trưởng">
            <PersonSelect
              label="Tổ trưởng"
              excludeRoles={[Role.ADMIN]}
              initialName={cur?.lead?.fullName}
            />
          </Form.Item>
          <Form.Item name="overseerId" label="Phó hiệu trưởng phụ trách">
            <PersonSelect
              label="Phó hiệu trưởng phụ trách"
              roles={[Role.VICE_PRINCIPAL, Role.PRINCIPAL]}
              initialName={cur?.overseer?.fullName}
            />
          </Form.Item>
        </FormModal>
      </ResultPanel>
      <Card
        size="small"
        title="Thay đổi trưởng tổ, người phụ trách gần đây"
        style={{ marginTop: 16 }}
      >
        <List
          size="small"
          dataSource={q.data?.changes ?? []}
          locale={{ emptyText: 'Chưa có thay đổi nào' }}
          renderItem={(c) => (
            <List.Item>
              {formatVnDateTime(c.at)} · {c.actorName}: {c.text}
            </List.Item>
          )}
        />
      </Card>
    </>
  )
}
