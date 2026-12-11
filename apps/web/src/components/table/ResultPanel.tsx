import type { ReactNode } from 'react'
import { Button, Card, Space } from 'antd'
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

/** Khung "Kết quả tìm kiếm" với nút Thêm mới / Xuất Excel ở tiêu đề. */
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
  const hasExtra = onAdd || exportHref || extra
  return (
    <Card
      size="small"
      title={title}
      extra={
        hasExtra ? (
          <Space wrap>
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
          </Space>
        ) : undefined
      }
    >
      {children}
    </Card>
  )
}
