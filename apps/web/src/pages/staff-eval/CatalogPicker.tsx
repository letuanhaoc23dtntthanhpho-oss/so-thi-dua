import { useState } from 'react'
import { Alert, Select, Skeleton, Table, Typography } from 'antd'
import { suggestedMonthly, type WorkItemDto } from '@sotd/shared'
import { usePositions, useWorkItems } from '../../api/staff-eval'
import { errorMessage } from '../../lib/errors'
import { fmt } from './format'

/** Số lượng gợi ý một tháng; 0 thì để 1. Vị trí tính cho cả bộ phận: không gợi ý (0). */
export function suggestedQty(item: WorkItemDto, teamQuantities: boolean): number {
  if (teamQuantities) return 0
  return suggestedMonthly(item.annualQty) || 1
}

/**
 * Chọn việc từ danh mục một vị trí (đổi vị trí để lấy việc kiêm nhiệm). `multiple`: chọn nhiều.
 */
export function CatalogPicker({
  defaultPositionId,
  multiple,
  selected,
  onSelect
}: {
  defaultPositionId: string | null
  multiple: boolean
  selected: readonly string[]
  /** `positionTeamQuantities` để người gọi biết có gợi ý số lượng hay không. */
  onSelect(items: WorkItemDto[], teamQuantities: boolean): void
}) {
  const positions = usePositions()
  const [positionId, setPositionId] = useState<string | undefined>(defaultPositionId ?? undefined)
  const items = useWorkItems(positionId)
  const team = positions.data?.find((p) => p.id === positionId)?.teamQuantities ?? false
  return (
    <div>
      <label htmlFor="catalog-position">Vị trí việc làm (đổi vị trí để chọn việc kiêm nhiệm)</label>
      <Select
        id="catalog-position"
        showSearch
        optionFilterProp="label"
        style={{ width: '100%', marginBottom: 8 }}
        loading={positions.isLoading}
        placeholder="Chọn vị trí"
        value={positionId}
        onChange={setPositionId}
        options={(positions.data ?? []).map((p) => ({ value: p.id, label: p.name }))}
      />
      {positions.isError && (
        <Alert
          type="warning"
          showIcon
          message={errorMessage(positions.error)}
          style={{ marginBottom: 8 }}
        />
      )}
      {team && (
        <Typography.Paragraph type="secondary">
          Danh mục này tính cho cả bộ phận nên không gợi ý số lượng; hãy nhập số của từng người.
        </Typography.Paragraph>
      )}
      {items.isLoading ? (
        <Skeleton active />
      ) : (
        <Table<WorkItemDto>
          size="small"
          rowKey="id"
          pagination={false}
          scroll={{ y: 320 }}
          dataSource={items.data ?? []}
          locale={{ emptyText: positionId ? 'Vị trí này chưa có danh mục việc' : 'Chọn vị trí' }}
          rowSelection={{
            type: multiple ? 'checkbox' : 'radio',
            selectedRowKeys: [...selected],
            onChange: (_k, rows) => onSelect(rows, team)
          }}
          columns={[
            { title: 'Việc', dataIndex: 'name' },
            { title: 'Đơn vị', dataIndex: 'unit', width: 90 },
            { title: 'Hệ số', dataIndex: 'coefficient', width: 70, render: (v: number) => fmt(v) },
            {
              title: 'Gợi ý/tháng',
              key: 'sug',
              width: 100,
              render: (_v, r) => (team ? '–' : fmt(suggestedQty(r, false)))
            }
          ]}
        />
      )}
    </div>
  )
}
