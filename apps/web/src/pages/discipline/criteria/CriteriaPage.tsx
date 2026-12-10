import { useState } from 'react'
import { App, Form, Input, InputNumber, Select } from 'antd'
import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Navigate } from 'react-router'
import { isValidMaxScore, ScoringTab, type CriterionDto } from '@sotd/shared'
import {
  useCreateCriterion,
  useCriteriaTable,
  useDeleteCriterion,
  useUpdateCriterion
} from '../../../api/criteria'
import { useAuth } from '../../../auth/AuthProvider'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../../components/table'
import { errorMessage } from '../../../lib/errors'

const TAB_LABEL: Record<ScoringTab, string> = {
  DORM: 'Kí túc',
  AREA: 'Khu vực',
  CLASS: 'Lớp học'
}
const TAB_OPTIONS = (Object.keys(TAB_LABEL) as ScoringTab[]).map((value) => ({
  value,
  label: TAB_LABEL[value]
}))
const RANGE_MSG = 'Điểm tối đa phải là bội số của 0.5, trong (0, 100]'

interface CriteriaFilters extends FilterValues {
  tab?: string
  q?: string
}
const DEFAULTS: CriteriaFilters = { tab: '', q: '' }

interface CriterionFormValues {
  tab?: ScoringTab
  name: string
  maxScore: number | null
}

export function CriteriaPage() {
  const { me } = useAuth()
  if (!me) return null
  if (!me.capabilities.manageCriteria) return <Navigate to="/" replace />
  return <CriteriaView />
}

function CriteriaView() {
  const { message } = App.useApp()
  const state = useTableState<CriteriaFilters>(DEFAULTS)
  const table = useCriteriaTable(state.params)
  const create = useCreateCriterion()
  const update = useUpdateCriterion()
  const del = useDeleteCriterion()
  const [form, setForm] = useState<{ mode: 'create' } | { mode: 'edit'; row: CriterionDto } | null>(
    null
  )

  const editing = form?.mode === 'edit' ? form.row : null

  const submit = async (v: CriterionFormValues) => {
    const input = { name: v.name.trim(), maxScore: v.maxScore as number }
    if (editing) await update.mutateAsync({ id: editing.id, ...input })
    else await create.mutateAsync({ tab: v.tab as ScoringTab, ...input })
    setForm(null)
  }

  const columns: DataColumn<CriterionDto>[] = [
    { title: 'Mục', key: 'tab', render: (_v, c) => TAB_LABEL[c.tab] },
    { title: 'Tên tiêu chí', dataIndex: 'name', key: 'name' },
    { title: 'Điểm tối đa', dataIndex: 'maxScore', key: 'maxScore' }
  ]

  const actions: RowAction<CriterionDto>[] = [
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
      confirm: 'Xóa tiêu chí này?',
      onClick: (c) => del.mutate(c.id, { onError: (e) => void message.error(errorMessage(e)) })
    }
  ]

  return (
    <div>
      <SearchPanel<CriteriaFilters>
        initialValues={state.filters}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="tab" label="Mục">
          <Select allowClear placeholder="Tất cả" options={TAB_OPTIONS} />
        </Form.Item>
        <Form.Item name="q" label="Tên tiêu chí">
          <Input maxLength={100} allowClear />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={<ImportButton kind="criteria" title="Nhập Excel tiêu chí" />}
        onAdd={() => setForm({ mode: 'create' })}
        exportHref={exportUrl('/criteria/list/export', state.filterParams)}
      >
        <DataTable<CriterionDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(c) => c.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có tiêu chí nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
        />
      </ResultPanel>
      <FormModal<CriterionFormValues>
        open={form !== null}
        title={editing ? 'Sửa tiêu chí' : 'Thêm tiêu chí'}
        initialValues={
          editing
            ? { name: editing.name, maxScore: editing.maxScore }
            : { tab: 'DORM', name: '', maxScore: null }
        }
        onCancel={() => setForm(null)}
        onSubmit={submit}
      >
        {!editing && (
          <Form.Item name="tab" label="Mục" rules={[{ required: true, message: 'Chọn mục' }]}>
            <Select aria-label="Mục" options={TAB_OPTIONS} />
          </Form.Item>
        )}
        <Form.Item
          name="name"
          label="Tên tiêu chí"
          rules={[
            { required: true, whitespace: true, message: 'Nhập tên tiêu chí' },
            { max: 100, message: 'Tên tối đa 100 ký tự' }
          ]}
        >
          <Input aria-label="Tên tiêu chí" />
        </Form.Item>
        <Form.Item
          name="maxScore"
          label="Điểm tối đa"
          rules={[
            { required: true, message: 'Nhập điểm tối đa' },
            {
              validator: (_, value: number | null) =>
                value === null || value === undefined || isValidMaxScore(value)
                  ? Promise.resolve()
                  : Promise.reject(new Error(RANGE_MSG))
            }
          ]}
        >
          <InputNumber
            aria-label="Điểm tối đa"
            step={0.5}
            min={0.5}
            max={100}
            style={{ width: '100%' }}
          />
        </Form.Item>
      </FormModal>
    </div>
  )
}
