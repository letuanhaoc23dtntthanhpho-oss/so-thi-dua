import { useState } from 'react'
import { App, DatePicker, Modal } from 'antd'
import { type Dayjs } from 'dayjs'
import { fromVnPicker, toVnPicker } from '../../../lib/vn-time'
import type { LeaveDto } from '@sotd/shared'
import { useConfirmReturn } from '../../../api/leave'
import { errorMessage } from '../../../lib/errors'

export function ReturnTimeModal({
  leave,
  onClose
}: {
  leave: LeaveDto | null
  onClose: () => void
}) {
  return leave ? <Inner leave={leave} onClose={onClose} /> : null
}

function Inner({ leave, onClose }: { leave: LeaveDto; onClose: () => void }) {
  const { message } = App.useApp()
  const confirm = useConfirmReturn()
  const [value, setValue] = useState<Dayjs>(() => toVnPicker())
  const [changed, setChanged] = useState(false)
  const ok = async () => {
    try {
      await confirm.mutateAsync({
        id: leave.id,
        ...(changed ? { at: fromVnPicker(value).toISOString() } : {})
      })
      void message.success('Đã ghi nhận về')
      onClose()
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }
  return (
    <Modal
      open
      title={`Học sinh ${leave.student.fullName} đã về`}
      okText="Xác nhận"
      cancelText="Đóng"
      confirmLoading={confirm.isPending}
      onOk={() => void ok()}
      onCancel={onClose}
    >
      <DatePicker
        aria-label="Giờ về thực tế"
        showTime
        allowClear={false}
        format="HH:mm DD/MM/YYYY"
        style={{ width: '100%' }}
        value={value}
        onChange={(v) => {
          if (v) {
            setValue(v)
            setChanged(true)
          }
        }}
      />
    </Modal>
  )
}
