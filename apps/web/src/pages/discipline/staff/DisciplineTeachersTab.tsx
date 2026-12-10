import { useEffect, useState } from 'react'
import { Alert, App, Form, Input, Select } from 'antd'
import { DeleteOutlined } from '@ant-design/icons'
import type { DisciplineTeacherRowDto } from '@sotd/shared'
import {
  useDepartmentOptions,
  useDisciplineTeacherTable,
  useSetDisciplineTeacher,
  useTeacherSearch
} from '../../../api/staff'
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

interface Filters extends FilterValues {
  q?: string
  departmentId?: string
}
const DEFAULTS: Filters = { q: '', departmentId: '' }
const DEBOUNCE_MS = 300

function TeacherPicker({ onChange }: { value?: string; onChange?: (v: string) => void }) {
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [input])
  const search = useTeacherSearch(q)
  return (
    <Select
      showSearch
      aria-label="Giáo viên"
      placeholder="Gõ tên hoặc email giáo viên"
      filterOption={false}
      searchValue={input}
      onSearch={setInput}
      notFoundContent={q ? 'Không tìm thấy' : null}
      onChange={onChange}
      options={(search.data ?? []).map((t) => ({
        value: t.id,
        label: `${t.fullName}${t.department ? ` — ${t.department.name}` : ''}`,
        title: `${t.fullName}${t.department ? ` — ${t.department.name}` : ''}`
      }))}
    />
  )
}

export function DisciplineTeachersTab() {
  const { message } = App.useApp()
  const state = useTableState<Filters>(DEFAULTS)
  const table = useDisciplineTeacherTable(state.params)
  const departments = useDepartmentOptions(true)
  const setFlag = useSetDisciplineTeacher()
  const [adding, setAdding] = useState(false)

  const columns: DataColumn<DisciplineTeacherRowDto>[] = [
    { title: 'Họ tên', dataIndex: 'fullName', key: 'fullName' },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    { title: 'Tổ', key: 'department', render: (_v, t) => t.departmentName ?? '—' }
  ]
  const actions: RowAction<DisciplineTeacherRowDto>[] = [
    {
      key: 'remove',
      label: 'Bỏ phụ trách nề nếp',
      icon: <DeleteOutlined />,
      danger: true,
      confirm: 'Bỏ vai trò phụ trách nề nếp của giáo viên này?',
      onClick: (t) =>
        setFlag.mutate(
          { id: t.id, value: false },
          { onError: (e) => void message.error(errorMessage(e)) }
        )
    }
  ]

  const noFilter = !state.filterParams.q && !state.filterParams.departmentId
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
        <Form.Item name="departmentId" label="Tổ">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Tất cả"
            options={(departments.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
          />
        </Form.Item>
      </SearchPanel>
      {table.isSuccess && table.data.total === 0 && noFilter && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title="Chưa có giáo viên phụ trách nề nếp — đề nghị xem lại mới chỉ được báo cho người chấm; Quản trị viên vẫn xử lý được."
        />
      )}
      <ResultPanel
        extra={<ImportButton kind="disciplineTeachers" title="Nhập Excel giáo viên nề nếp" />}
        onAdd={() => setAdding(true)}
        exportHref={exportUrl('/admin/discipline-teachers/list/export', state.filterParams)}
      >
        <DataTable<DisciplineTeacherRowDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(t) => t.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có giáo viên phụ trách nề nếp"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
        />
      </ResultPanel>
      <FormModal<{ teacherId: string }>
        open={adding}
        title="Thêm giáo viên phụ trách nề nếp"
        onCancel={() => setAdding(false)}
        onSubmit={async (v) => {
          await setFlag.mutateAsync({ id: v.teacherId, value: true })
          setAdding(false)
        }}
      >
        <Form.Item
          name="teacherId"
          label="Giáo viên"
          rules={[{ required: true, message: 'Chọn giáo viên' }]}
        >
          <TeacherPicker />
        </Form.Item>
      </FormModal>
    </div>
  )
}
