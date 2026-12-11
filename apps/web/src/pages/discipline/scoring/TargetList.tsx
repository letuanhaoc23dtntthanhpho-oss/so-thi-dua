import { useMemo, useState } from 'react'
import { Empty, Input, List, Skeleton, Tag } from 'antd'
import { foldVi, type ScoringTargetDto } from '@sotd/shared'
import { useScoringTargets } from '../../../api/scoring'
import { QueryErrorResult } from '../../../components/QueryState'

export interface TargetListProps {
  categoryId: string
  onPick: (t: ScoringTargetDto) => void
}

/** Danh sách đối tượng chấm của một nội dung; lọc tại chỗ theo tên (không dấu). */
export function TargetList({ categoryId, onPick }: TargetListProps) {
  const [q, setQ] = useState('')
  const { data, isLoading, error, refetch } = useScoringTargets(categoryId)
  const rows = useMemo(() => {
    const key = foldVi(q.trim())
    return (data ?? []).filter((t) => foldVi(t.name).includes(key))
  }, [data, q])

  return (
    <div>
      <Input.Search
        aria-label="Tìm theo tên"
        data-guide="scoring.search"
        placeholder="Tìm theo tên"
        allowClear
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ marginBottom: 12 }}
      />
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : error ? (
        <QueryErrorResult error={error} onRetry={() => void refetch()} />
      ) : (
        <List
          bordered
          dataSource={rows}
          locale={{
            emptyText: (
              <Empty
                description={
                  q.trim()
                    ? 'Không có đối tượng khớp tìm kiếm'
                    : 'Chưa có đối tượng để chấm trong nội dung này'
                }
              />
            )
          }}
          renderItem={(t) => (
            <List.Item
              key={t.id}
              data-guide="scoring.target"
              onClick={() => onPick(t)}
              style={{ cursor: 'pointer', minHeight: 48 }}
              actions={[
                t.todayCount === 0 ? (
                  <Tag key="n">chưa</Tag>
                ) : (
                  <Tag key="n" color="blue">{`${t.todayCount} lượt`}</Tag>
                )
              ]}
            >
              {/* <li> giữ vai trò listitem (axe); phần bấm được bằng bàn phím nằm bên trong. Chuột: onClick của <li>. */}
              <div
                role="button"
                tabIndex={0}
                style={{ flex: 1, minWidth: 0 }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onPick(t)
                  }
                }}
              >
                <List.Item.Meta title={t.name} description={t.className ?? undefined} />
              </div>
            </List.Item>
          )}
        />
      )}
    </div>
  )
}
