import { useEffect, useRef } from 'react'
import { Alert, Button } from 'antd'

export interface UndoBarProps {
  count: number
  onUndo: () => void
  onClose: () => void
  durationMs?: number
  /** Thay thông điệp mặc định Đã lưu N dòng. */
  message?: string
}

/** Thanh hoàn tác cố định cuối màn hình; tự đóng sau `durationMs` (mặc định 10 giây). */
export function UndoBar({ count, onUndo, onClose, durationMs = 10_000, message }: UndoBarProps) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const t = setTimeout(() => closeRef.current(), durationMs)
    return () => clearTimeout(t)
  }, [durationMs])
  return (
    <Alert
      type="success"
      showIcon
      title={message ?? `Đã lưu ${count} dòng.`}
      action={
        <Button size="small" type="primary" onClick={onUndo}>
          Hoàn tác
        </Button>
      }
      style={{
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 1100,
        maxWidth: 560,
        margin: '0 auto'
      }}
    />
  )
}
