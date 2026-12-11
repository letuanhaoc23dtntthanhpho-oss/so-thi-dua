import { useState } from 'react'
import { App, Form, Input, Select } from 'antd'
import { DeleteOutlined, EditOutlined, FolderOpenOutlined } from '@ant-design/icons'
import { Navigate, useNavigate } from 'react-router'
import type { ScoringCategoryDto, TargetKind } from '@sotd/shared'
import {
  useCategoryTable,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory
} from '../../../api/scoring-config'
import { useAuth } from '../../../auth/AuthProvider'
import {
  DataTable,
  FormModal,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../../components/table'
import { errorMessage } from '../../../lib/errors'

export const KIND_LABEL: Record<TargetKind, string> = {
  CLASS: 'Theo lớp',
  CUSTOM: 'Danh sách riêng'
}
const KIND_OPTIONS = (Object.keys(KIND_LABEL) as TargetKind[]).map((value) => ({
  value,
  label: KIND_LABEL[value]
}))

interface Filters extends FilterValues {
  q?: string
}
const DEFAULTS: Filters = { q: '' }

interface FormValues {
  name: string
  targetKind: TargetKind
}

export function ContentListPage() {
  const { me } = useAuth()
  if (!me) return null
  if (!me.capabilities.manageCriteria) return <Navigate to="/" replace />
  return <ContentListView />
}

function ContentListView() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const state = useTableState<Filters>(DEFAULTS)
  const table = useCategoryTable(state.params)
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const del = useDeleteCategory()
  const [form, setForm] = useState<
    { mode: 'create' } | { mode: 'edit'; row: ScoringCategoryDto } | null
  >(null)
  const editing = form?.mode === 'edit' ? form.row : null

  const submit = async (v: FormValues) => {
    const body = { name: v.name.trim(), targetKind: v.targetKind }
    if (editing) await update.mutateAsync({ id: editing.id, ...body })
    else await create.mutateAsync(body)
    setForm(null)
  }

  const columns: DataColumn<ScoringCategoryDto>[] = [
    { title: 'Tên nội dung', dataIndex: 'name', key: 'name' },
    { title: 'Kiểu đối tượng', key: 'kind', render: (_v, c) => KIND_LABEL[c.targetKind] },
    {
      title: 'Số đối tượng',
      key: 'targetCount',
      render: (_v, c) => (c.targetKind === 'CLASS' ? '—' : c.targetCount)
    },
    { title: 'Số tiêu chí', dataIndex: 'criterionCount', key: 'criterionCount' }
  ]

  const actions: RowAction<ScoringCategoryDto>[] = [
    {
      key: 'open',
      label: 'Mở',
      icon: <FolderOpenOutlined />,
      guide: 'content.open',
      onClick: (c) => void navigate(`/ne-nep/noi-dung/${c.id}`)
    },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      onClick: (c) => setForm({ mode: 'edit', row: c })
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      danger: true,
      confirm: 'Xóa nội dung chấm này?',
      onClick: (c) => del.mutate(c.id, { onError: (e) => void message.error(errorMessage(e)) })
    }
  ]

  return (
    <div>
      <SearchPanel<Filters>
        initialValues={state.filters}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="q" label="Tên nội dung">
          <Input aria-label="Tên nội dung" maxLength={100} allowClear />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        addGuide="content.add"
        onAdd={() => setForm({ mode: 'create' })}
        exportHref={exportUrl('/scoring/categories/list/export', state.filterParams)}
      >
        <DataTable<ScoringCategoryDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(c) => c.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có nội dung chấm nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
        />
      </ResultPanel>
      <FormModal<FormValues>
        open={form !== null}
        title={editing ? 'Sửa nội dung chấm' : 'Thêm nội dung chấm'}
        initialValues={
          editing
            ? { name: editing.name, targetKind: editing.targetKind }
            : { name: '', targetKind: 'CUSTOM' }
        }
        onCancel={() => setForm(null)}
        onSubmit={submit}
      >
        <Form.Item
          name="name"
          label="Tên nội dung"
          rules={[
            { required: true, whitespace: true, message: 'Nhập tên nội dung' },
            { max: 100, message: 'Tên tối đa 100 ký tự' }
          ]}
        >
          <Input aria-label="Tên nội dung" autoFocus />
        </Form.Item>
        <Form.Item
          name="targetKind"
          label="Kiểu đối tượng"
          extra="Không đổi được khi đã có phiếu chấm"
        >
          <Select aria-label="Kiểu đối tượng" options={KIND_OPTIONS} />
        </Form.Item>
      </FormModal>
    </div>
  )
}
