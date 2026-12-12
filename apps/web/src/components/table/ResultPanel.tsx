import type { ReactNode } from 'react'
import { Button, Card, Grid, Space } from 'antd'
import { DownloadOutlined, PlusOutlined } from '@ant-design/icons'
import type { GuideTargetId } from '@sotd/shared'

export interface ResultPanelProps {
  title?: string
  onAdd?: () => void
  addLabel?: string
  /** Điểm neo (`data-guide`) của nút Thêm / Xuất Excel cho trợ lý robot. */
  addGuide?: GuideTargetId
  exportGuide?: GuideTargetId
  /** URL tải Excel (từ `exportUrl`); không có thì ẩn nút. */
  exportHref?: string
  extra?: ReactNode
  children: ReactNode
}

/**
 * Khung "Kết quả tìm kiếm" với nút Thêm mới / Xuất Excel.
 * Màn hình rộng: nút ở bên phải tiêu đề. Điện thoại (< 576px): nút xuống một hàng riêng
 * dưới tiêu đề để không đè lên chữ.
 */
export function ResultPanel({
  title = 'Kết quả tìm kiếm',
  onAdd,
  addLabel = 'Thêm mới',
  addGuide,
  exportGuide,
  exportHref,
  extra,
  children
}: ResultPanelProps) {
  const screens = Grid.useBreakpoint()
  const narrow = screens.sm === false
  const hasExtra = onAdd || exportHref || extra
  const buttons = (
    <>
      {extra}
      {onAdd && (
        <Button type="primary" icon={<PlusOutlined />} onClick={onAdd} data-guide={addGuide}>
          {addLabel}
        </Button>
      )}
      {exportHref && (
        <Button icon={<DownloadOutlined />} href={exportHref} data-guide={exportGuide}>
          Xuất Excel
        </Button>
      )}
    </>
  )
  return (
    <Card
      size="small"
      title={title}
      extra={hasExtra && !narrow ? <Space wrap>{buttons}</Space> : undefined}
    >
      {hasExtra && narrow && (
        <div
          data-testid="result-panel-actions"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}
        >
          {buttons}
        </div>
      )}
      {children}
    </Card>
  )
}
