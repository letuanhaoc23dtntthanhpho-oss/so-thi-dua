import type { ReactNode } from 'react'
import { Button, Empty, Result, Skeleton } from 'antd'
import { errorMessage } from '../lib/errors'

export interface QueryStateProps {
  isLoading: boolean
  isError: boolean
  error: unknown
  onRetry: () => void
  isEmpty: boolean
  emptyText: string
  skeletonRows?: number
  children: ReactNode
}

/** Khối lỗi tải dữ liệu có nút Thử lại (dùng riêng được, ví dụ trong ResponsiveList). */
export function QueryErrorResult({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Result
      status="error"
      title="Không tải được dữ liệu"
      subTitle={errorMessage(error)}
      extra={<Button onClick={onRetry}>Thử lại</Button>}
    />
  )
}

/** Thứ tự: đang tải → lỗi → rỗng → nội dung. */
export function QueryState({
  isLoading,
  isError,
  error,
  onRetry,
  isEmpty,
  emptyText,
  skeletonRows,
  children
}: QueryStateProps) {
  if (isLoading) return <Skeleton active paragraph={{ rows: skeletonRows ?? 4 }} />
  if (isError) return <QueryErrorResult error={error} onRetry={onRetry} />
  if (isEmpty) return <Empty description={emptyText} />
  return <>{children}</>
}
