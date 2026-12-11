import { useState } from 'react'
import { App, Button, DatePicker, Drawer, Form, Grid, Input, Select, Space } from 'antd'
import { type Dayjs } from 'dayjs'
import { fromVnPicker, toVnPicker } from '../../../lib/vn-time'
import { LEAVE_TIME_ERROR_LABEL, validateLeaveTimes } from '@sotd/shared'
import { useCreateLeave, useLeaveStudents } from '../../../api/leave'
import { errorMessage } from '../../../lib/errors'

export interface LeaveFormDrawerProps {
  open: boolean
  mode: 'self' | 'monitor' | 'manager'
  onClose: () => void
}

const FMT = 'HH:mm DD/MM/YYYY'

function defaultOut(): Dayjs {
  const now = toVnPicker()
  const rem = now.minute() % 5
  return now
    .add(rem === 0 && now.second() === 0 ? 0 : 5 - rem, 'minute')
    .second(0)
    .millisecond(0)
}

export function LeaveFormDrawer(props: LeaveFormDrawerProps) {
  // Mount lại mỗi lần mở để giờ mặc định tính lại.
  return props.open ? <Inner {...props} /> : null
}

function Inner({ mode, onClose }: LeaveFormDrawerProps) {
  const screens = Grid.useBreakpoint()
  const { message } = App.useApp()
  const create = useCreateLeave()
  const [search, setSearch] = useState('')
  const students = useLeaveStudents(search, mode !== 'self')
  const [target, setTarget] = useState<string>('self')
  const [reason, setReason] = useState('')
  const [out, setOut] = useState<Dayjs | null>(() => defaultOut())
  const [ret, setRet] = useState<Dayjs | null>(() => defaultOut().add(2, 'hour'))
  const [error, setError] = useState<string | null>(null)

  const studentOptions = (students.data ?? []).map((s) => ({
    value: s.id,
    label: s.className ? `${s.fullName} · ${s.className}` : s.fullName
  }))

  const submit = async () => {
    let studentId: string | undefined
    if (mode === 'manager') {
      if (target === 'self') {
        setError('Vui lòng chọn học sinh')
        return
      }
      studentId = target
    } else if (mode === 'monitor' && target !== 'self') {
      studentId = target
    }
    if (!reason.trim()) {
      setError('Vui lòng nhập lý do')
      return
    }
    if (!out || !ret) {
      setError('Vui lòng chọn giờ đi và giờ về')
      return
    }
    const check = validateLeaveTimes(
      { plannedOutAt: fromVnPicker(out), plannedReturnAt: fromVnPicker(ret) },
      new Date()
    )
    if (!check.ok) {
      setError(LEAVE_TIME_ERROR_LABEL[check.reason])
      return
    }
    setError(null)
    try {
      const r = await create.mutateAsync({
        ...(studentId ? { studentId } : {}),
        reason: reason.trim(),
        plannedOutAt: fromVnPicker(out).toISOString(),
        plannedReturnAt: fromVnPicker(ret).toISOString()
      })
      void message.success(
        r.status === 'APPROVED' ? 'Đã tạo đơn (đã duyệt)' : 'Đã gửi đơn xin ra ngoài'
      )
      onClose()
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      size={screens.md ? 480 : '100%'}
      title={mode === 'manager' ? 'Tạo đơn cho học sinh' : 'Xin ra ngoài'}
    >
      <Form layout="vertical" onFinish={() => void submit()}>
        {mode === 'monitor' && (
          <Form.Item label="Cho">
            <Select
              aria-label="Cho"
              showSearch={{ onSearch: setSearch, filterOption: false }}
              value={target}
              onChange={setTarget}
              options={[{ value: 'self', label: 'Bản thân' }, ...studentOptions]}
            />
          </Form.Item>
        )}
        {mode === 'manager' && (
          <Form.Item label="Học sinh" required>
            <Select
              aria-label="Học sinh"
              placeholder="Chọn học sinh"
              showSearch={{ onSearch: setSearch, filterOption: false }}
              value={target === 'self' ? undefined : target}
              onChange={setTarget}
              options={studentOptions}
            />
          </Form.Item>
        )}
        <Form.Item label="Lý do" required>
          <Input.TextArea
            aria-label="Lý do"
            maxLength={500}
            showCount
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Form.Item>
        <Form.Item label="Giờ đi dự kiến" required>
          <DatePicker
            aria-label="Giờ đi dự kiến"
            showTime
            format={FMT}
            minuteStep={5}
            allowClear={false}
            style={{ width: '100%' }}
            value={out}
            onChange={setOut}
          />
        </Form.Item>
        <Form.Item label="Giờ về dự kiến" required>
          <DatePicker
            aria-label="Giờ về dự kiến"
            showTime
            format={FMT}
            minuteStep={5}
            allowClear={false}
            style={{ width: '100%' }}
            value={ret}
            onChange={setRet}
          />
        </Form.Item>
        {error && (
          <div role="alert" style={{ color: '#cf1322', marginBottom: 12 }}>
            {error}
          </div>
        )}
        <Space>
          <Button type="primary" htmlType="submit" loading={create.isPending}>
            Gửi đơn
          </Button>
          <Button onClick={onClose}>Đóng</Button>
        </Space>
      </Form>
    </Drawer>
  )
}
