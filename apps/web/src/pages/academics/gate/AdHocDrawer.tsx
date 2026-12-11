import { useState } from 'react'
import { App, Button, DatePicker, Drawer, Grid, Input, Select, Space } from 'antd'
import { type Dayjs } from 'dayjs'
import { fromVnPicker, toVnPicker } from '../../../lib/vn-time'
import { AD_HOC_DEFAULT_RETURN_MS, type LeaveDto } from '@sotd/shared'
import { useGateAdHoc } from '../../../api/gate'
import { useLeaveStudents } from '../../../api/leave'
import { errorMessage } from '../../../lib/errors'

export interface AdHocDrawerProps {
  open: boolean
  onClose: () => void
  onCreated: (l: LeaveDto) => void
}

export function AdHocDrawer({ open, onClose, onCreated }: AdHocDrawerProps) {
  const screens = Grid.useBreakpoint()
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Ra ngoài không có đơn"
      size={screens.md ? 480 : '100%'}
      destroyOnHidden
    >
      {open && <Form onClose={onClose} onCreated={onCreated} />}
    </Drawer>
  )
}

function defaultReturn(): Dayjs {
  return toVnPicker(Date.now() + AD_HOC_DEFAULT_RETURN_MS)
    .second(0)
    .millisecond(0)
}

function Form({ onClose, onCreated }: Omit<AdHocDrawerProps, 'open'>) {
  const { message } = App.useApp()
  const create = useGateAdHoc()
  const [q, setQ] = useState('')
  const students = useLeaveStudents(q, true)
  const [studentId, setStudentId] = useState<string | undefined>()
  const [reason, setReason] = useState('')
  const [ret, setRet] = useState<Dayjs>(defaultReturn)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!studentId) return setError('Vui lòng chọn học sinh')
    if (!reason.trim()) return setError('Vui lòng nhập lý do')
    setError(null)
    try {
      const l = await create.mutateAsync({
        studentId,
        reason: reason.trim(),
        plannedReturnAt: fromVnPicker(ret).toISOString()
      })
      void message.success('Đã ghi nhận ra ngoài không có đơn')
      onCreated(l)
      onClose()
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }

  const font = { fontSize: 16 }
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Select
        aria-label="Học sinh"
        showSearch
        size="large"
        placeholder="Chọn học sinh"
        style={{ width: '100%', ...font }}
        filterOption={false}
        onSearch={setQ}
        value={studentId}
        onChange={setStudentId}
        options={(students.data ?? []).map((s) => ({
          value: s.id,
          label: `${s.fullName} · ${s.className}`
        }))}
      />
      <Input.TextArea
        aria-label="Lý do"
        placeholder="Lý do"
        rows={3}
        style={font}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <DatePicker
        aria-label="Giờ về dự kiến"
        showTime={{ format: 'HH:mm' }}
        format="HH:mm DD/MM/YYYY"
        minuteStep={5}
        allowClear={false}
        size="large"
        style={{ width: '100%' }}
        value={ret}
        onChange={(v) => v && setRet(v)}
      />
      {error && (
        <div role="alert" style={{ color: '#ff4d4f', fontSize: 16 }}>
          {error}
        </div>
      )}
      <Button
        type="primary"
        block
        size="large"
        loading={create.isPending}
        onClick={() => void submit()}
        style={{ minHeight: 48, fontSize: 16 }}
      >
        Ghi nhận ra ngoài
      </Button>
    </Space>
  )
}
