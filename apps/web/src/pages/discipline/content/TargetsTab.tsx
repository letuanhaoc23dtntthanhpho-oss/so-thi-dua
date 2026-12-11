import { useState } from 'react'
import { App, Form, Input, Select, Switch, Tag } from 'antd'
import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import type { ScoringTargetRowDto } from '@sotd/shared'
import {
  useCreateTarget,
  useDeleteTarget,
  useTargetTable,
  useUpdateTarget
} from '../../../api/scoring-config'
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
import { ClassField } from './ClassField'

interface Filters extends FilterValues {
  q?: string
  classId?: string
  scoring?: string
}
const DEFAULTS: Filters = { q: '', classId: '', scoring: '' }

interface FormValues {
  name: string
  classId: string | null | undefined
  scoringEnabled: boolean
}

/** Tab Đối tượng của nội dung kiểu Danh sách riêng. */
export function TargetsTab({ categoryId }: { categoryId: string }) {
  const { message } = App.useApp()
  const state = useTableState<Filters>(DEFAULTS)
  const params = { ...state.params, categoryId }
  const table = useTargetTable(params)
  const create = useCreateTarget()
  const update = useUpdateTarget()
  const del = useDeleteTarget()
  const [form, setForm] = useState<
    { mode: 'create' } | { mode: 'edit'; row: ScoringTargetRowDto } | null
  >(null)
  const editing = form?.mode === 'edit' ? form.row : null

  const submit = async (v: FormValues) => {
    const body = {
      name: v.name.trim(),
      classId: v.classId ?? null,
      scoringEnabled: v.scoringEnabled
    }
    if (editing) await update.mutateAsync({ id: editing.id, ...body })
    else await create.mutateAsync({ categoryId, ...body })
    setForm(null)
  }

  const columns: DataColumn<ScoringTargetRowDto>[] = [
    { title: 'Tên đối tượng', dataIndex: 'name', key: 'name' },
    { title: 'Lớp phụ trách', key: 'class', render: (_v, t) => t.className ?? '' },
    {
      title: 'Chấm điểm',
      key: 'scoring',
      render: (_v, t) => (t.scoringEnabled ? <Tag color="green">Bật</Tag> : <Tag>Tắt</Tag>)
    }
  ]
  const actions: RowAction<ScoringTargetRowDto>[] = [
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      onClick: (t) => setForm({ mode: 'edit', row: t })
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      danger: true,
      confirm: 'Xóa đối tượng này?',
      onClick: (t) => del.mutate(t.id, { onError: (e) => void message.error(errorMessage(e)) })
    }
  ]

  return (
    <div>
      <SearchPanel<Filters>
        initialValues={state.filters}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="q" label="Tên đối tượng">
          <Input aria-label="Tên đối tượng" maxLength={100} allowClear />
        </Form.Item>
        <Form.Item name="classId" label="Lớp phụ trách">
          <ClassField placeholder="Tất cả" label="Lớp phụ trách" />
        </Form.Item>
        <Form.Item name="scoring" label="Chấm điểm">
          <Select
            aria-label="Chấm điểm"
            allowClear
            placeholder="Tất cả"
            options={[
              { value: 'true', label: 'Bật' },
              { value: 'false', label: 'Tắt' }
            ]}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={
          <ImportButton
            kind="targets"
            title="Nhập Excel đối tượng"
            query={{ categoryId }}
            guide="content.import-targets"
          />
        }
        addGuide="content.add-target"
        onAdd={() => setForm({ mode: 'create' })}
        exportHref={exportUrl('/scoring/targets/list/export', {
          ...state.filterParams,
          categoryId
        })}
      >
        <DataTable<ScoringTargetRowDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(t) => t.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có đối tượng nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
        />
      </ResultPanel>
      <FormModal<FormValues>
        open={form !== null}
        title={editing ? 'Sửa đối tượng' : 'Thêm đối tượng'}
        initialValues={
          editing
            ? {
                name: editing.name,
                classId: editing.classId ?? undefined,
                scoringEnabled: editing.scoringEnabled
              }
            : { name: '', classId: undefined, scoringEnabled: true }
        }
        onCancel={() => setForm(null)}
        onSubmit={submit}
      >
        <Form.Item
          name="name"
          label="Tên đối tượng"
          rules={[
            { required: true, whitespace: true, message: 'Nhập tên đối tượng' },
            { max: 100, message: 'Tên tối đa 100 ký tự' }
          ]}
        >
          <Input aria-label="Tên đối tượng" autoFocus />
        </Form.Item>
        <Form.Item name="classId" label="Lớp phụ trách">
          <ClassField label="Lớp phụ trách" />
        </Form.Item>
        <Form.Item name="scoringEnabled" label="Chấm điểm" valuePropName="checked">
          <Switch aria-label="Bật chấm" />
        </Form.Item>
      </FormModal>
    </div>
  )
}
