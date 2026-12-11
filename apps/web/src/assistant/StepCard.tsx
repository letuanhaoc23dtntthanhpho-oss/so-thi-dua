import { Button, Typography } from 'antd'
import type { GuideStep } from '@sotd/shared'

export const MISSING_TEXT =
  'Mình chưa thấy mục này trên màn hình — có thể bạn cần làm bước trước hoặc tài khoản chưa có quyền.'

export interface StepCardProps {
  step: GuideStep
  index: number
  total: number
  status: 'searching' | 'found' | 'missing'
  /** Danh sách xổ của antd đang mở: thẻ không nhận chuột. */
  passive?: boolean
  onSkipAll(): void
  onPrev(): void
  onNext(): void
  onRetry(): void
}

/** Thẻ hướng dẫn của một bước: tiêu đề, nội dung, Bỏ qua / Quay lại / Tiếp theo (hoặc thông báo không tìm thấy). */
export function StepCard({
  step,
  index,
  total,
  status,
  passive = false,
  onSkipAll,
  onPrev,
  onNext,
  onRetry
}: StepCardProps) {
  const last = index === total - 1
  return (
    <div
      role="dialog"
      aria-label={`Bước ${index + 1}/${total}`}
      style={{ pointerEvents: passive ? 'none' : 'auto' }}
    >
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Bước {index + 1}/{total}
      </Typography.Text>
      <Typography.Title level={5} style={{ margin: '2px 0 4px' }}>
        {step.title}
      </Typography.Title>
      {status === 'missing' ? (
        <Typography.Paragraph type="warning" style={{ margin: '0 0 8px' }}>
          {MISSING_TEXT}
        </Typography.Paragraph>
      ) : (
        <Typography.Paragraph style={{ margin: '0 0 8px' }}>
          {status === 'searching' ? 'Đang tìm mục này trên màn hình…' : step.body}
        </Typography.Paragraph>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <Button size="small" type="text" onClick={onSkipAll}>
          Bỏ qua
        </Button>
        {status === 'missing' ? (
          <>
            <Button size="small" onClick={onRetry}>
              Thử lại
            </Button>
            <Button size="small" type="primary" onClick={onNext}>
              {last ? 'Hoàn tất' : 'Bỏ qua bước'}
            </Button>
          </>
        ) : (
          <>
            <Button size="small" onClick={onPrev} disabled={index === 0}>
              Quay lại
            </Button>
            <Button size="small" type="primary" onClick={onNext}>
              {last ? 'Hoàn tất' : 'Tiếp theo'}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
