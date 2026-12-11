import { useState } from 'react'
import { App, Form, Input } from 'antd'
import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import type { CriterionDto } from '@sotd/shared'
import {
  useCreateCriterion,
  useCriteriaTable,
  useDeleteCriterion,
  useUpdateCriterion
} from '../../../api/criteria'
import {
  DataTable,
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
import { CriterionFormModal } from './CriterionFormModal'
import { formatScore, levelPointsText } from './CriteriaSheet'

interface Filters extends FilterValues {
  q?: string
}
const DEFAULTS: Filters = { q: '' }

/** Tab Tiêu chí của một nội dung chấm. */
export function CriteriaTab({ categoryId }: { categoryId: string }) {
  const { message } = App.useApp()
  const state = useTableState<Filters>(DEFAULTS)
  const table = useCriteriaTable({ ...state.params, categoryId })
  const create = useCreateCriterion()
  const update = useUpdateCriterion()
  const del = useDeleteCriterion()
  const [form, setForm] = useState<{ mode: 'create' } | { mode: 'edit'; row: CriterionDto } | null>(
    null
  )
  const editing = form?.mode === 'edit' ? form.row : null

  const columns: DataColumn<CriterionDto>[] = [
    { title: 'Tiêu chí', dataIndex: 'name', key: 'name' },
    {
      title: 'Điểm tối đa',
      key: 'maxScore',
      render: (_v, c) => formatScore(c.maxScore)
    },
    { title: 'Số mức', key: 'levelCount', render: (_v, c) => c.levels.length },
    {
      title: 'Các mức trừ',
      key: 'levels',
      render: (_v, c) =>
        c.levels.length === 0 ? (
          ''
        ) : (
          <div>
            {c.levels.map((l) => (
              <div key={l.id}>
                {l.code ? <b>{l.code}</b> : null}
                {l.code ? ' ' : ''}
                {l.description} — {levelPointsText(l)}
              </div>
            ))}
          </div>
        )
    }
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
      <SearchPanel<Filters>
        initialValues={state.filters}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="q" label="Tên tiêu chí">
          <Input aria-label="Tên tiêu chí" maxLength={100} allowClear />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={
          <ImportButton
            kind="criteria"
            title="Nhập Excel tiêu chí"
            query={{ categoryId }}
            guide="content.import-criteria"
          />
        }
        addGuide="content.add-criterion"
        onAdd={() => setForm({ mode: 'create' })}
        exportHref={exportUrl('/criteria/list/export', { ...state.filterParams, categoryId })}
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
      <CriterionFormModal
        open={form !== null}
        criterion={editing}
        onCancel={() => setForm(null)}
        onSubmit={async (v) => {
          if (editing) await update.mutateAsync({ id: editing.id, ...v })
          else await create.mutateAsync({ categoryId, ...v })
          setForm(null)
        }}
      />
    </div>
  )
}
