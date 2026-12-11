import { useEffect, useRef } from 'react'
import { Alert, Button, Grid } from 'antd'
import { BOTTOM_NAV_HEIGHT } from '../layouts/layout-constants'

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
  const mobile = !Grid.useBreakpoint().md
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
        // Trên mobile nằm trên thanh điều hướng dưới.
        bottom: mobile ? `calc(${BOTTOM_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))` : 16,
        zIndex: 1100,
        maxWidth: 560,
        margin: '0 auto'
      }}
    />
  )
}

/** Chiều cao dự phòng của UndoBar + khoảng cách, px: dùng để nâng nút nổi lên trên thanh hoàn tác. */
export const UNDO_BAR_SPACE = 72

/** `bottom` cho nút nổi cố định cuối màn hình: nằm trên thanh điều hướng dưới (mobile) và trên UndoBar nếu đang hiện. */
export function floatingBottom(mobile: boolean, undoVisible: boolean): string {
  const px = (mobile ? BOTTOM_NAV_HEIGHT + 16 : 16) + (undoVisible ? UNDO_BAR_SPACE : 0)
  return mobile ? `calc(${px}px + env(safe-area-inset-bottom))` : `${px}px`
}
