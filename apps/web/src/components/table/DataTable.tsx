import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { Button, Card, Empty, Grid, Pagination, Popconfirm, Spin, Table, Tooltip } from 'antd'
import type { ColumnType } from 'antd/es/table'
import { QueryErrorResult } from '../QueryState'
import { useStaggerIn } from '../motion'
import { PAGE_SIZE_OPTIONS as TABLE_PAGE_SIZE_OPTIONS, type GuideTargetId } from '@sotd/shared'

export type RowAction<T> = {
  key: string
  label: string
  icon: ReactNode
  onClick(row: T): void
  danger?: boolean
  confirm?: string
  /** Điểm neo cho trợ lý robot (`data-guide`). */
  guide?: GuideTargetId
  hidden?(row: T): boolean
  disabled?(row: T): boolean
}

export type DataColumn<T> = ColumnType<T> & { cardHidden?: boolean }

export interface DataTableProps<T extends object> {
  rows: T[]
  rowKey(row: T): string
  columns: DataColumn<T>[]
  actions?: RowAction<T>[]
  loading?: boolean
  error?: unknown
  onRetry?(): void
  emptyText?: string
  page: number
  pageSize: number
  /** Không truyền ⇒ phân trang phía client trên `rows`. */
  total?: number
  onPageChange(page: number, pageSize: number): void
  cardTitle?(row: T): ReactNode
  /** Tô nổi một dòng (bảng và thẻ). */
  rowStyle?(row: T): CSSProperties | undefined
}

function cellValue<T extends object>(col: DataColumn<T>, row: T, index: number): ReactNode {
  const path = col.dataIndex
  let value: unknown
  if (path !== undefined) {
    const keys = Array.isArray(path) ? path : [path]
    value = keys.reduce<unknown>(
      (acc, k) =>
        acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[String(k)] : undefined,
      row
    )
  }
  if (col.render) {
    const rendered = col.render(value, row, index)
    if (
      rendered &&
      typeof rendered === 'object' &&
      'children' in (rendered as object) &&
      !('$$typeof' in (rendered as object))
    ) {
      return (rendered as { children: ReactNode }).children
    }
    return rendered as ReactNode
  }
  return value as ReactNode
}

function RowActions<T extends object>({ row, actions }: { row: T; actions: RowAction<T>[] }) {
  return (
    <span style={{ display: 'inline-flex', gap: 4 }}>
      {actions
        .filter((a) => !a.hidden?.(row))
        .map((a) => {
          const btn = (
            <Button
              key={a.key}
              type="text"
              size="small"
              danger={a.danger}
              icon={a.icon}
              aria-label={a.label}
              data-guide={a.guide}
              disabled={a.disabled?.(row)}
              onClick={a.confirm ? undefined : () => a.onClick(row)}
              style={{ minWidth: 24, minHeight: 24 }}
            />
          )
          if (a.confirm) {
            return (
              <Popconfirm
                key={a.key}
                title={a.confirm}
                okText="Đồng ý"
                cancelText="Hủy"
                okButtonProps={{ danger: a.danger }}
                disabled={a.disabled?.(row)}
                onConfirm={() => a.onClick(row)}
              >
                <Tooltip title={a.label}>{btn}</Tooltip>
              </Popconfirm>
            )
          }
          return (
            <Tooltip key={a.key} title={a.label}>
              {btn}
            </Tooltip>
          )
        })}
    </span>
  )
}

/** Bảng dày có STT, cột Thao tác, phân trang kiểu quản trị; thẻ trên điện thoại. */
export function DataTable<T extends object>({
  rows,
  rowKey,
  columns,
  actions,
  loading,
  error,
  onRetry,
  emptyText = 'Không có dữ liệu',
  page,
  pageSize,
  total,
  onPageChange,
  cardTitle,
  rowStyle
}: DataTableProps<T>) {
  const screens = Grid.useBreakpoint()
  const wrapRef = useRef<HTMLDivElement>(null)
  const clientSide = total === undefined
  const count = total ?? rows.length
  const lastPage = Math.max(1, Math.ceil(count / pageSize))

  useEffect(() => {
    if (!loading && !error && count > 0 && page > lastPage) onPageChange(lastPage, pageSize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, page, pageSize, loading, error])

  // Vùng cuộn của bảng phải focus được bằng bàn phím (axe: scrollable-region-focusable).
  useEffect(() => {
    wrapRef.current
      ?.querySelectorAll('.ant-table-content, .ant-table-body')
      .forEach((el) => el.setAttribute('tabindex', '0'))
  })

  const rowsKey = (clientSide ? rows.slice((page - 1) * pageSize, page * pageSize) : rows)
    .map(rowKey)
    .join('|')
  useStaggerIn(
    wrapRef,
    [rowsKey, loading],
    '.ant-table-tbody > tr.ant-table-row, :scope > .ant-card'
  )

  if (error) return <QueryErrorResult error={error} onRetry={onRetry ?? (() => undefined)} />

  const visibleRows = clientSide ? rows.slice((page - 1) * pageSize, page * pageSize) : rows
  const hasActions = !!actions && actions.length > 0
  const offset = (page - 1) * pageSize

  const pager = (
    <Pagination
      current={Math.min(page, lastPage)}
      pageSize={pageSize}
      total={count}
      pageSizeOptions={[...TABLE_PAGE_SIZE_OPTIONS]}
      showSizeChanger
      showQuickJumper
      showTotal={(t) => `Tổng số dòng ${t}`}
      align="end"
      size={screens.md ? undefined : 'small'}
      style={{ marginTop: 12 }}
      onChange={(p, s) => onPageChange(p, s)}
    />
  )

  if (!screens.md) {
    const labelled = columns.filter((c) => !c.cardHidden)
    const titleCol = cardTitle ? undefined : labelled[0]
    const bodyCols = cardTitle ? labelled : labelled.slice(1)
    return (
      <Spin spinning={loading ?? false}>
        {visibleRows.length === 0 ? (
          <Empty description={emptyText} />
        ) : (
          <div ref={wrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {visibleRows.map((row, i) => (
              <Card
                key={rowKey(row)}
                size="small"
                style={{ overflowWrap: 'anywhere', ...rowStyle?.(row) }}
                title={
                  cardTitle ? cardTitle(row) : titleCol ? cellValue(titleCol, row, i) : undefined
                }
                extra={hasActions ? <RowActions row={row} actions={actions} /> : undefined}
              >
                {bodyCols.map((c, ci) => {
                  const v = cellValue(c, row, i)
                  if (v === null || v === undefined || v === '' || v === false) return null
                  return (
                    <div key={String(c.key ?? ci)} style={{ display: 'flex', gap: 8 }}>
                      <span style={{ color: 'rgba(0,0,0,0.65)', flex: '0 0 40%' }}>
                        {c.title as ReactNode}
                      </span>
                      <span style={{ flex: 1 }}>{v}</span>
                    </div>
                  )
                })}
              </Card>
            ))}
          </div>
        )}
        {count > 0 && pager}
      </Spin>
    )
  }

  const tableColumns: DataColumn<T>[] = [
    {
      title: 'STT',
      key: '__stt',
      width: 64,
      align: 'center',
      fixed: 'left',
      render: (_v, _r, i) => offset + i + 1
    },
    ...columns.map(({ cardHidden: _h, ...c }) => c),
    ...(hasActions
      ? [
          {
            title: 'Thao tác',
            key: '__actions',
            fixed: 'right' as const,
            align: 'center' as const,
            width: 24 * actions.length + 4 * (actions.length - 1) + 32,
            render: (_v: unknown, row: T) => <RowActions row={row} actions={actions} />
          }
        ]
      : [])
  ]

  return (
    <div ref={wrapRef}>
      <Table<T>
        size="small"
        bordered
        dataSource={visibleRows}
        rowKey={rowKey}
        onRow={rowStyle ? (row) => ({ style: rowStyle(row) }) : undefined}
        columns={tableColumns}
        loading={loading}
        pagination={false}
        sticky={!!screens.lg}
        scroll={screens.lg ? { x: 'max-content', y: 'calc(100dvh - 360px)' } : { x: 'max-content' }}
        locale={{ emptyText: <Empty description={emptyText} /> }}
      />
      {pager}
    </div>
  )
}
