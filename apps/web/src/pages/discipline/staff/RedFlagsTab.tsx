import { useEffect, useState } from 'react'
import { App, Form, Input, Select } from 'antd'
import { DeleteOutlined } from '@ant-design/icons'
import type { RedFlagStudentDto } from '@sotd/shared'
import { useClasses } from '../../../api/classes'
import { useRedFlagTable, useSetRedFlag, useStudentSearch } from '../../../api/staff'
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

type Row = Omit<RedFlagStudentDto, 'isRedFlag'>

interface Filters extends FilterValues {
  q?: string
  classId?: string
}
const DEFAULTS: Filters = { q: '', classId: '' }
const DEBOUNCE_MS = 300

function StudentPicker({ onChange }: { value?: string; onChange?: (v: string) => void }) {
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [input])
  const search = useStudentSearch(q)
  return (
    <Select
      showSearch
      aria-label="Học sinh"
      placeholder="Gõ tên hoặc email học sinh"
      filterOption={false}
      searchValue={input}
      onSearch={setInput}
      notFoundContent={q ? 'Không tìm thấy' : null}
      onChange={onChange}
      options={(search.data ?? []).map((s) => ({
        value: s.id,
        label: `${s.fullName}${s.className ? ` — ${s.className}` : ''}`,
        title: `${s.fullName}${s.className ? ` — ${s.className}` : ''}`
      }))}
    />
  )
}

export function RedFlagsTab() {
  const { message } = App.useApp()
  const state = useTableState<Filters>(DEFAULTS)
  const table = useRedFlagTable(state.params)
  const classes = useClasses()
  const setFlag = useSetRedFlag()
  const [adding, setAdding] = useState(false)

  const columns: DataColumn<Row>[] = [
    { title: 'Họ tên', dataIndex: 'fullName', key: 'fullName' },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    { title: 'Lớp', key: 'class', render: (_v, s) => s.className ?? '—' }
  ]
  const actions: RowAction<Row>[] = [
    {
      key: 'remove',
      label: 'Bỏ Cờ đỏ',
      icon: <DeleteOutlined />,
      danger: true,
      confirm: 'Bỏ Cờ đỏ của học sinh này?',
      onClick: (s) =>
        setFlag.mutate(
          { id: s.id, value: false },
          { onError: (e) => void message.error(errorMessage(e)) }
        )
    }
  ]

  return (
    <div>
      <SearchPanel<Filters>
        initialValues={state.filters}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="q" label="Họ tên / email">
          <Input maxLength={100} allowClear />
        </Form.Item>
        <Form.Item name="classId" label="Lớp">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tất cả"
            options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={<ImportButton kind="redFlags" title="Nhập Excel cờ đỏ" />}
        addGuide="staff.add-redflag"
        onAdd={() => setAdding(true)}
        exportHref={exportUrl('/admin/students/red-flags/export', state.filterParams)}
      >
        <DataTable<Row>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(s) => s.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có học sinh Cờ đỏ"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
        />
      </ResultPanel>
      <FormModal<{ studentId: string }>
        open={adding}
        title="Thêm học sinh Cờ đỏ"
        onCancel={() => setAdding(false)}
        onSubmit={async (v) => {
          await setFlag.mutateAsync({ id: v.studentId, value: true })
          setAdding(false)
        }}
      >
        <Form.Item
          name="studentId"
          label="Học sinh"
          rules={[{ required: true, message: 'Chọn học sinh' }]}
        >
          <StudentPicker />
        </Form.Item>
      </FormModal>
    </div>
  )
}
