import type { ReactNode } from 'react'
import { Button, Card, Space } from 'antd'
import { DownloadOutlined, PlusOutlined } from '@ant-design/icons'

export interface ResultPanelProps {
  title?: string
  onAdd?: () => void
  addLabel?: string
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
              <Button type="primary" icon={<PlusOutlined />} onClick={onAdd}>
                {addLabel}
              </Button>
            )}
            {exportHref && (
              <Button icon={<DownloadOutlined />} href={exportHref}>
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
