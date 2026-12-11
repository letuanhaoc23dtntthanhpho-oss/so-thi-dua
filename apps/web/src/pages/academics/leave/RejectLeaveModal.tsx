import { useState } from 'react'
import { App, Input, Modal, Typography } from 'antd'
import type { LeaveDto } from '@sotd/shared'
import { useRejectLeave } from '../../../api/leave'
import { errorMessage } from '../../../lib/errors'

/** Hộp thoại từ chối đơn: bắt buộc ghi lý do. */
export function RejectLeaveModal({
  leave,
  onClose
}: {
  leave: LeaveDto | null
  onClose: () => void
}) {
  const { message } = App.useApp()
  const reject = useRejectLeave()
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setNote('')
    setError(null)
    onClose()
  }

  const submit = async () => {
    if (!leave) return
    if (!note.trim()) {
      setError('Vui lòng nhập lý do từ chối')
      return
    }
    try {
      await reject.mutateAsync({ id: leave.id, note: note.trim() })
      void message.success('Đã từ chối đơn')
      close()
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }

  return (
    <Modal
      open={leave !== null}
      title="Từ chối đơn"
      okText="Xác nhận"
      cancelText="Đóng"
      onOk={() => void submit()}
      onCancel={close}
      confirmLoading={reject.isPending}
      cancelButtonProps={{ disabled: reject.isPending }}
    >
      <Input.TextArea
        aria-label="Lý do từ chối"
        rows={3}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <Typography.Text type="danger">{error}</Typography.Text>}
    </Modal>
  )
}
