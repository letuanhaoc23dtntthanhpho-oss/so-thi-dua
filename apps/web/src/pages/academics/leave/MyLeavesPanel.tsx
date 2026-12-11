import { useState } from 'react'
import { App, Form, Segmented, Select, Typography } from 'antd'
import { CloseCircleOutlined } from '@ant-design/icons'
import type { LeaveDto, LeaveListState } from '@sotd/shared'
import { useAuth } from '../../../auth/AuthProvider'
import { useCancelLeave, useLeaves } from '../../../api/leave'
import {
  DayField,
  DataTable,
  ResultPanel,
  SearchPanel,
  useTableState,
  type DataColumn,
  type RowAction
} from '../../../components/table'
import { errorMessage } from '../../../lib/errors'
import { formatVnShort } from '../../../lib/format'
import { LeaveFormDrawer } from './LeaveFormDrawer'
import { LeaveStateTag } from './LeaveStateTag'

const STATES: { value: LeaveListState; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'OUTSIDE', label: 'Đang ở ngoài' },
  { value: 'FINISHED', label: 'Đã kết thúc' }
]

const DEFAULTS = { state: 'ALL', from: '', to: '' }
type Filters = typeof DEFAULTS

export function MyLeavesPanel() {
  const { me } = useAuth()
  const { message } = App.useApp()
  const [view, setView] = useState<'mine' | 'created'>('mine')
  const [open, setOpen] = useState(false)
  const table = useTableState<Filters>(DEFAULTS)
  const monitor = Boolean(me?.capabilities.requestLeaveForClassmates)
  const q = useLeaves({
    view,
    ...table.filterParams,
    page: String(table.page),
    pageSize: String(table.pageSize)
  })
  const cancel = useCancelLeave()

  const actions: RowAction<LeaveDto>[] = [
    {
      key: 'cancel',
      label: 'Hủy đơn',
      icon: <CloseCircleOutlined />,
      danger: true,
      confirm: 'Hủy đơn này?',
      hidden: (l) => !l.canCancel,
      onClick: async (l) => {
        try {
          await cancel.mutateAsync(l.id)
          void message.success('Đã hủy đơn')
        } catch (e) {
          void message.error(errorMessage(e))
        }
      }
    }
  ]

  const columns: DataColumn<LeaveDto>[] = [
    { title: 'Ngày tạo', key: 'createdAt', render: (_, l) => formatVnShort(l.createdAt) },
    {
      title: 'Cho',
      key: 'for',
      render: (_, l) => (l.student.id === me?.user.id ? 'Bản thân' : l.student.fullName)
    },
    { title: 'Lý do', dataIndex: 'reason', key: 'reason' },
    { title: 'Đi dự kiến', key: 'po', render: (_, l) => formatVnShort(l.plannedOutAt) },
    { title: 'Về dự kiến', key: 'pr', render: (_, l) => formatVnShort(l.plannedReturnAt) },
    {
      title: 'Trạng thái',
      key: 'state',
      render: (_, l) => (
        <>
          <LeaveStateTag leave={l} />
          {l.status === 'REJECTED' && l.decisionNote && (
            <div>
              <Typography.Text type="danger">Lý do từ chối: {l.decisionNote}</Typography.Text>
            </div>
          )}
        </>
      )
    }
  ]

  return (
    <>
      {monitor && (
        <div style={{ marginBottom: 12 }}>
          <Segmented
            aria-label="Nhóm đơn"
            value={view}
            onChange={(v) => {
              setView(v as 'mine' | 'created')
              table.reset()
            }}
            options={[
              { value: 'mine', label: 'Đơn của tôi' },
              { value: 'created', label: 'Đơn tôi tạo' }
            ]}
          />
        </div>
      )}
      <SearchPanel<Filters>
        initialValues={table.filters}
        onSearch={table.apply}
        onReset={table.reset}
      >
        <Form.Item name="state" label="Trạng thái">
          <Select aria-label="Trạng thái" options={STATES} />
        </Form.Item>
        <Form.Item name="from" label="Từ ngày">
          <DayField label="Từ ngày" />
        </Form.Item>
        <Form.Item name="to" label="Đến ngày">
          <DayField label="Đến ngày" />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        onAdd={() => setOpen(true)}
        addLabel="Xin ra ngoài"
        addGuide="academics.request-leave"
      >
        <DataTable<LeaveDto>
          rows={q.data?.items ?? []}
          rowKey={(l) => l.id}
          columns={columns}
          actions={actions}
          loading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          total={q.data?.total ?? 0}
          page={table.page}
          pageSize={table.pageSize}
          onPageChange={table.setPage}
          cardTitle={(l) => formatVnShort(l.createdAt)}
          emptyText="Em chưa có đơn xin ra ngoài nào"
        />
      </ResultPanel>
      <LeaveFormDrawer
        open={open}
        mode={monitor ? 'monitor' : 'self'}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
