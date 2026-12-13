import { useState } from 'react'
import { Input, Modal, Typography } from 'antd'

/** Hộp nhập lý do bắt buộc (trả lại, mở lại, từ chối). */
export function ReasonModal({
  open,
  title,
  label,
  note,
  okText,
  onCancel,
  onOk,
  busy
}: {
  open: boolean
  title: string
  label: string
  /** Dòng lưu ý dưới ô nhập (vd. ai sẽ đọc được lý do). */
  note?: string
  okText: string
  onCancel(): void
  onOk(reason: string): void
  busy?: boolean
}) {
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const empty = reason.trim() === ''
  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      cancelText="Hủy"
      confirmLoading={busy}
      onCancel={onCancel}
      onOk={() => {
        setTouched(true)
        if (!empty) onOk(reason.trim())
      }}
      afterClose={() => {
        setReason('')
        setTouched(false)
      }}
    >
      <label htmlFor="reason-text">{label}</label>
      <Input.TextArea
        id="reason-text"
        rows={3}
        maxLength={500}
        showCount
        status={touched && empty ? 'error' : undefined}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {note && (
        <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
          {note}
        </Typography.Paragraph>
      )}
      {touched && empty && (
        <Typography.Text type="danger" role="alert">
          Vui lòng ghi lý do
        </Typography.Text>
      )}
    </Modal>
  )
}
