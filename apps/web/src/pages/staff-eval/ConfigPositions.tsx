import { useState } from 'react'
import { App as AntdApp, Card, Form, Input, InputNumber, Select, Switch, Typography } from 'antd'
import { DeleteOutlined, EditOutlined, UnorderedListOutlined } from '@ant-design/icons'
import type { JobPositionDto, WorkItemDto } from '@sotd/shared'
import {
  useDeletePosition,
  useDeleteWorkItem,
  useSavePosition,
  useSaveWorkItem,
  useStaffEvalConfig,
  useWorkItems
} from '../../api/staff-eval'
import { DataTable, FormModal, ResultPanel, type DataColumn } from '../../components/table'
import { errorMessage } from '../../lib/errors'
import { fmt } from './format'

type PosValues = {
  name: string
  formula: 'STAFF' | 'MANAGER'
  quotaGroup: string
  teamQuantities: boolean
}
type ItemValues = Omit<WorkItemDto, 'id' | 'positionId' | 'note'> & { note: string | null }

function WorkItems({ position }: { position: JobPositionDto }) {
  const { message } = AntdApp.useApp()
  const q = useWorkItems(position.id)
  const save = useSaveWorkItem()
  const del = useDeleteWorkItem()
  const [editing, setEditing] = useState<WorkItemDto | 'new' | null>(null)
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const cur = editing === 'new' ? null : editing
  const columns: DataColumn<WorkItemDto>[] = [
    { title: 'Nhóm', dataIndex: 'section', key: 'section' },
    { title: 'Việc', dataIndex: 'name', key: 'name' },
    { title: 'Đơn vị', dataIndex: 'unit', key: 'unit' },
    { title: 'SP quy đổi/năm', key: 'annual', align: 'right', render: (_v, i) => fmt(i.annualQty) },
    { title: 'Hệ số', key: 'coef', align: 'right', render: (_v, i) => fmt(i.coefficient) }
  ]
  return (
    <Card size="small" title={`Danh mục việc: ${position.name}`} style={{ marginTop: 16 }}>
      <ResultPanel title="Danh mục việc" onAdd={() => setEditing('new')}>
        <DataTable<WorkItemDto>
          rows={q.data ?? []}
          rowKey={(i) => i.id}
          columns={columns}
          loading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          emptyText="Vị trí này chưa có danh mục việc"
          page={paging.page}
          pageSize={paging.pageSize}
          onPageChange={(page, pageSize) => setPaging({ page, pageSize })}
          cardTitle={(i) => <strong>{i.name}</strong>}
          actions={[
            { key: 'edit', label: 'Sửa việc', icon: <EditOutlined />, onClick: setEditing },
            {
              key: 'del',
              label: 'Xóa việc',
              icon: <DeleteOutlined />,
              danger: true,
              confirm: 'Xóa việc này khỏi danh mục? Phiếu cũ không bị đổi.',
              onClick: (i) =>
                del.mutate(i.id, { onError: (e) => void message.error(errorMessage(e)) })
            }
          ]}
        />
      </ResultPanel>
      <FormModal<ItemValues>
        open={editing !== null}
        title={cur ? 'Sửa việc' : 'Thêm việc'}
        width={720}
        initialValues={{
          section: cur?.section ?? '',
          name: cur?.name ?? '',
          description: cur?.description ?? '',
          unit: cur?.unit ?? '',
          annualQty: cur?.annualQty ?? 0,
          complexity: cur?.complexity ?? 1,
          coefficient: cur?.coefficient ?? 1,
          note: cur?.note ?? null
        }}
        onCancel={() => setEditing(null)}
        onSubmit={async (v) => {
          await save.mutateAsync({
            id: cur?.id,
            body: {
              positionId: position.id,
              section: v.section.trim(),
              name: v.name.trim(),
              description: (v.description ?? '').trim(),
              unit: v.unit.trim(),
              annualQty: v.annualQty,
              complexity: v.complexity,
              coefficient: v.coefficient,
              note: v.note?.trim() ? v.note.trim() : null
            }
          })
          setEditing(null)
        }}
      >
        <Form.Item
          name="section"
          label="Nhóm"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item
          name="name"
          label="Tên việc"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <Input maxLength={500} />
        </Form.Item>
        <Form.Item name="description" label="Mô tả">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
        <Form.Item
          name="unit"
          label="Đơn vị tính"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <Input maxLength={50} />
        </Form.Item>
        <Form.Item
          name="annualQty"
          label="Sản phẩm quy đổi cả năm"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <InputNumber min={0} decimalSeparator="," />
        </Form.Item>
        <Form.Item
          name="complexity"
          label="Độ phức tạp (1–5)"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <InputNumber min={1} max={5} precision={0} />
        </Form.Item>
        <Form.Item
          name="coefficient"
          label="Hệ số quy đổi"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <InputNumber min={0.01} decimalSeparator="," />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú">
          <Input maxLength={500} />
        </Form.Item>
      </FormModal>
    </Card>
  )
}

/** Vị trí việc làm và danh mục việc kèm hệ số. */
export function ConfigPositions() {
  const { message } = AntdApp.useApp()
  const q = useStaffEvalConfig()
  const save = useSavePosition()
  const del = useDeletePosition()
  const [editing, setEditing] = useState<JobPositionDto | 'new' | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const positions = q.data?.positions ?? []
  const cur = editing === 'new' ? null : editing
  const selected = positions.find((p) => p.id === open)
  const columns: DataColumn<JobPositionDto>[] = [
    { title: 'Vị trí', dataIndex: 'name', key: 'name' },
    {
      title: 'Công thức',
      key: 'f',
      render: (_v, p) => (p.formula === 'MANAGER' ? 'Cán bộ quản lý' : 'Giáo viên, nhân viên')
    },
    { title: 'Nhóm chỉ tiêu', dataIndex: 'quotaGroup', key: 'g' },
    { title: 'Tính cho cả bộ phận', key: 't', render: (_v, p) => (p.teamQuantities ? 'Có' : '–') },
    { title: 'Số việc', dataIndex: 'itemCount', key: 'n', align: 'right' }
  ]
  return (
    <div>
      <ResultPanel title="Vị trí việc làm" onAdd={() => setEditing('new')}>
        <DataTable<JobPositionDto>
          rows={positions}
          rowKey={(p) => p.id}
          columns={columns}
          loading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          emptyText="Chưa có vị trí nào"
          page={paging.page}
          pageSize={paging.pageSize}
          onPageChange={(page, pageSize) => setPaging({ page, pageSize })}
          cardTitle={(p) => <strong>{p.name}</strong>}
          actions={[
            {
              key: 'items',
              label: 'Xem danh mục việc',
              icon: <UnorderedListOutlined />,
              onClick: (p) => setOpen(p.id)
            },
            { key: 'edit', label: 'Sửa vị trí', icon: <EditOutlined />, onClick: setEditing },
            {
              key: 'del',
              label: 'Xóa vị trí',
              icon: <DeleteOutlined />,
              danger: true,
              confirm: 'Xóa vị trí này? Vị trí còn người thì không xóa được.',
              onClick: (p) =>
                del.mutate(p.id, { onError: (e) => void message.error(errorMessage(e)) })
            }
          ]}
        />
      </ResultPanel>
      {selected ? (
        <WorkItems key={selected.id} position={selected} />
      ) : (
        <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
          Chọn "Xem danh mục việc" ở một vị trí để sửa danh mục và hệ số.
        </Typography.Paragraph>
      )}
      <FormModal<PosValues>
        open={editing !== null}
        title={cur ? 'Sửa vị trí' : 'Thêm vị trí'}
        initialValues={{
          name: cur?.name ?? '',
          formula: cur?.formula ?? 'STAFF',
          quotaGroup: cur?.quotaGroup ?? 'Nhân viên',
          teamQuantities: cur?.teamQuantities ?? false
        }}
        onCancel={() => setEditing(null)}
        onSubmit={async (v) => {
          await save.mutateAsync({
            id: cur?.id,
            body: {
              name: v.name.trim(),
              formula: v.formula,
              quotaGroup: v.quotaGroup.trim(),
              teamQuantities: !!v.teamQuantities
            }
          })
          setEditing(null)
        }}
      >
        <Form.Item
          name="name"
          label="Tên vị trí"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="formula" label="Công thức tính điểm">
          <Select
            options={[
              { value: 'STAFF', label: 'Giáo viên, nhân viên, tổ trưởng: (a+b+c)/3' },
              { value: 'MANAGER', label: 'Hiệu trưởng, Phó hiệu trưởng: (a+b+c+d+đ+e)/6' }
            ]}
          />
        </Form.Item>
        <Form.Item
          name="quotaGroup"
          label="Nhóm chỉ tiêu (Quản lý / Giáo viên / Nhân viên)"
          rules={[{ required: true, message: 'Vui lòng nhập' }]}
        >
          <Input maxLength={50} />
        </Form.Item>
        <Form.Item
          name="teamQuantities"
          label="Danh mục tính cho cả bộ phận (không gợi ý số lượng)"
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>
      </FormModal>
    </div>
  )
}
