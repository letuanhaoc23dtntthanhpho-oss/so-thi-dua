import type { ReactNode } from 'react'
import { QueryErrorResult } from './QueryState'
import { Card, Empty, Grid, Pagination, Spin, Table } from 'antd'
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table'

export interface ResponsiveListProps<T> {
  rows: T[]
  rowKey: (row: T) => string
  /** Cột bảng (từ md trở lên). */
  columns: ColumnsType<T>
  /** Thẻ cho màn hình hẹp (dưới md). */
  renderCard: (row: T) => ReactNode
  loading?: boolean
  pagination?: TablePaginationConfig | false
  /** Lỗi tải dữ liệu: hiện khối lỗi thay cho danh sách. */
  error?: unknown
  onRetry?: () => void
  emptyText?: string
}

/** Bảng ở màn hình ≥ md (768px), danh sách thẻ ở màn hình hẹp. Dùng chung cho mọi tab Quản lý. */
export function ResponsiveList<T extends object>({
  rows,
  rowKey,
  columns,
  renderCard,
  loading,
  pagination = false,
  error,
  onRetry,
  emptyText = 'Không có dữ liệu'
}: ResponsiveListProps<T>) {
  const screens = Grid.useBreakpoint()
  if (error) return <QueryErrorResult error={error} onRetry={onRetry ?? (() => undefined)} />
  if (screens.md) {
    return (
      <Table<T>
        dataSource={rows}
        rowKey={rowKey}
        columns={columns}
        loading={loading}
        pagination={pagination}
        locale={{ emptyText: <Empty description={emptyText} /> }}
      />
    )
  }
  const pager: TablePaginationConfig = pagination || {}
  return (
    <Spin spinning={loading ?? false}>
      {rows.length === 0 ? (
        <Empty description={emptyText} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map((row) => (
            <Card key={rowKey(row)} size="small" style={{ overflowWrap: 'anywhere' }}>
              {renderCard(row)}
            </Card>
          ))}
        </div>
      )}
      {pagination && !(pager.hideOnSinglePage && (pager.total ?? 0) <= (pager.pageSize ?? 10)) && (
        <Pagination
          current={pager.current}
          pageSize={pager.pageSize}
          total={pager.total}
          showSizeChanger={pager.showSizeChanger}
          align="center"
          style={{ marginTop: 12 }}
          onChange={(page, size) => pager.onChange?.(page, size)}
        />
      )}
    </Spin>
  )
}
