import { useState } from 'react'
import { App, Badge, Form, Input, Segmented, Select } from 'antd'
import {
  CheckOutlined,
  CloseOutlined,
  RollbackOutlined,
  UndoOutlined,
  EyeOutlined
} from '@ant-design/icons'
import type { LeaveDto, LeaveListState } from '@sotd/shared'
import { useAuth } from '../../../auth/AuthProvider'
import { useClasses } from '../../../api/classes'
import { useAcknowledgeLeave, useApproveLeave, useCancelLeave, useLeaves } from '../../../api/leave'
import {
  DayField,
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type RowAction
} from '../../../components/table'
import { errorMessage } from '../../../lib/errors'
import { formatVnShort } from '../../../lib/format'
import { LeaveFormDrawer } from './LeaveFormDrawer'
import { LeaveStateTag } from './LeaveStateTag'
import { RejectLeaveModal } from './RejectLeaveModal'
import { ReturnTimeModal } from './ReturnTimeModal'
import { GateSlot } from './slots'

type Group = 'pending' | 'outside' | 'gate' | 'history'

const HISTORY_STATES: { value: LeaveListState; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'OUTSIDE', label: 'Đang ở ngoài' },
  { value: 'FINISHED', label: 'Đã kết thúc' }
]

const DEFAULTS = { classId: '', q: '', state: 'ALL', from: '', to: '' }
type Filters = typeof DEFAULTS

const time = (iso: string | null) => (iso ? formatVnShort(iso) : '—')

export function ManageLeavesPanel() {
  const { me } = useAuth()
  const { message } = App.useApp()
  const isAdmin = Boolean(me?.capabilities.isAdmin)
  const [group, setGroup] = useState<Group>('pending')
  const [creating, setCreating] = useState(false)
  const [returning, setReturning] = useState<LeaveDto | null>(null)
  const [rejecting, setRejecting] = useState<LeaveDto | null>(null)
  const table = useTableState<Filters>(DEFAULTS)
  const { filters } = table

  const classes = useClasses(false)
  const view = isAdmin ? 'all' : 'class'
  const classOptions = isAdmin
    ? (classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))
    : (me?.homeroomClasses ?? []).map((c) => ({ value: c.id, label: c.name }))
  const showClass = isAdmin || classOptions.length >= 2

  // Bộ lọc ĐÃ áp dụng; theo nhóm mà chỉ giữ phần có nghĩa.
  const state: LeaveListState =
    group === 'pending'
      ? 'PENDING'
      : group === 'outside'
        ? 'OUTSIDE'
        : ((filters.state || 'ALL') as LeaveListState)
  const applied: Record<string, string> = { view, state }
  if (filters.classId) applied.classId = filters.classId
  if (filters.q) applied.q = filters.q
  if (group === 'history') {
    if (filters.from) applied.from = filters.from
    if (filters.to) applied.to = filters.to
  }

  const pendingCount = useLeaves({
    view,
    state: 'PENDING',
    ...(filters.classId ? { classId: filters.classId } : {}),
    page: '1',
    pageSize: '1'
  })
  const list = useLeaves(
    { ...applied, page: String(table.page), pageSize: String(table.pageSize) },
    group !== 'gate'
  )

  const approve = useApproveLeave()
  const cancel = useCancelLeave()
  const ack = useAcknowledgeLeave()
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      void message.success(ok)
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }

  const actions: RowAction<LeaveDto>[] = [
    {
      key: 'approve',
      label: 'Duyệt',
      icon: <CheckOutlined />,
      guide: 'academics.approve-leave',
      hidden: (l) => !l.canApprove,
      disabled: (l) => approve.isPending && approve.variables?.id === l.id,
      onClick: (l) => void run(() => approve.mutateAsync({ id: l.id }), 'Đã duyệt đơn')
    },
    {
      key: 'reject',
      label: 'Từ chối',
      icon: <CloseOutlined />,
      danger: true,
      hidden: (l) => !l.canReject,
      onClick: (l) => setRejecting(l)
    },
    {
      key: 'revoke',
      label: 'Thu hồi',
      icon: <UndoOutlined />,
      confirm: 'Thu hồi đơn đã duyệt?',
      hidden: (l) => !(l.canCancel && l.status === 'APPROVED'),
      disabled: (l) => cancel.isPending && cancel.variables === l.id,
      onClick: (l) => void run(() => cancel.mutateAsync(l.id), 'Đã thu hồi đơn')
    },
    {
      key: 'return',
      label: 'Đã về',
      icon: <RollbackOutlined />,
      hidden: (l) => !l.canConfirmReturn,
      onClick: (l) => setReturning(l)
    },
    {
      key: 'ack',
      label: 'Đã biết',
      icon: <EyeOutlined />,
      hidden: (l) => !l.canAcknowledge,
      disabled: (l) => ack.isPending && ack.variables === l.id,
      onClick: (l) => void run(() => ack.mutateAsync(l.id), 'Đã xác nhận')
    }
  ]

  const columns: DataColumn<LeaveDto>[] = [
    { title: 'Học sinh', key: 'student', render: (_, l) => l.student.fullName },
    { title: 'Lớp', key: 'class', render: (_, l) => l.className ?? '—' },
    { title: 'Lý do', dataIndex: 'reason', key: 'reason' },
    { title: 'Đi dự kiến', key: 'po', render: (_, l) => time(l.plannedOutAt) },
    { title: 'Về dự kiến', key: 'pr', render: (_, l) => time(l.plannedReturnAt) },
    { title: 'Đi thực tế', key: 'ao', render: (_, l) => time(l.outAt) },
    { title: 'Về thực tế', key: 'ar', render: (_, l) => time(l.returnedAt) },
    { title: 'Người duyệt', key: 'by', render: (_, l) => l.decidedByName ?? '—' },
    { title: 'Trạng thái', key: 'state', render: (_, l) => <LeaveStateTag leave={l} /> }
  ]

  return (
    <>
      <div style={{ marginBottom: 12, overflowX: 'auto', maxWidth: '100%' }}>
        <Segmented
          aria-label="Nhóm đơn"
          value={group}
          onChange={(v) => {
            setGroup(v as Group)
            table.reset()
          }}
          options={[
            {
              value: 'pending',
              label: (
                <span>
                  Chờ duyệt <Badge count={pendingCount.data?.total ?? 0} size="small" />
                </span>
              )
            },
            { value: 'outside', label: 'Đang ở ngoài' },
            { value: 'gate', label: 'Thực tế ra/vào cổng' },
            { value: 'history', label: 'Lịch sử' }
          ]}
        />
      </div>
      {group === 'gate' ? (
        <GateSlot />
      ) : (
        <>
          <SearchPanel<Filters>
            key={group}
            initialValues={filters}
            onSearch={table.apply}
            onReset={table.reset}
          >
            {showClass && (
              <Form.Item name="classId" label="Lớp">
                <Select
                  aria-label="Lớp"
                  allowClear
                  placeholder="Tất cả lớp"
                  options={classOptions}
                />
              </Form.Item>
            )}
            <Form.Item name="q" label="Học sinh">
              <Input aria-label="Học sinh" maxLength={100} allowClear />
            </Form.Item>
            {group === 'history' && (
              <>
                <Form.Item name="state" label="Trạng thái">
                  <Select aria-label="Trạng thái" options={HISTORY_STATES} />
                </Form.Item>
                <Form.Item name="from" label="Từ ngày">
                  <DayField label="Từ ngày" />
                </Form.Item>
                <Form.Item name="to" label="Đến ngày">
                  <DayField label="Đến ngày" />
                </Form.Item>
              </>
            )}
          </SearchPanel>
          <ResultPanel
            onAdd={() => setCreating(true)}
            addLabel="Tạo đơn cho HS"
            exportHref={exportUrl('/leave-requests/export', applied)}
          >
            <DataTable<LeaveDto>
              rows={list.data?.items ?? []}
              rowKey={(l) => l.id}
              columns={columns}
              actions={actions}
              loading={list.isLoading}
              error={list.error}
              onRetry={() => void list.refetch()}
              total={list.data?.total ?? 0}
              page={table.page}
              pageSize={table.pageSize}
              onPageChange={table.setPage}
              cardTitle={(l) =>
                l.className ? `${l.student.fullName} · ${l.className}` : l.student.fullName
              }
              emptyText={
                group === 'pending'
                  ? 'Không có đơn nào chờ duyệt'
                  : group === 'outside'
                    ? 'Không có học sinh nào đang ở ngoài'
                    : 'Không có đơn nào trong khoảng thời gian này'
              }
            />
          </ResultPanel>
        </>
      )}
      <LeaveFormDrawer open={creating} mode="manager" onClose={() => setCreating(false)} />
      <ReturnTimeModal leave={returning} onClose={() => setReturning(null)} />
      <RejectLeaveModal leave={rejecting} onClose={() => setRejecting(null)} />
    </>
  )
}
