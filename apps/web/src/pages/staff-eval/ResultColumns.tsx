import { Card, Table } from 'antd'
import { STAFF_EVAL_RANK_LABEL, type StaffEvaluationDto, type StaffEvalTotals } from '@sotd/shared'
import { fmt } from './format'

/** Ba cột điểm tự chấm / tổ / Hiệu trưởng (chỉ hiện chặng đã có). */
export function ResultColumns({ ev }: { ev: StaffEvaluationDto }) {
  const cols = [
    { key: 'SELF', label: 'Tự chấm' },
    { key: 'TEAM', label: 'Tổ' },
    { key: 'FINAL', label: 'Hiệu trưởng' }
  ] as const
  const totals = (k: (typeof cols)[number]['key']): StaffEvalTotals | undefined =>
    ev.stages[k]?.totals
  const rows = [
    { key: 'c', label: 'Tiêu chí 1 (/30)', get: (t: StaffEvalTotals) => fmt(t.common) },
    { key: 'w', label: 'Tiêu chí 2 (/70)', get: (t: StaffEvalTotals) => fmt(t.work) },
    { key: 't', label: 'Tổng điểm (/100)', get: (t: StaffEvalTotals) => fmt(t.total) },
    {
      key: 'r',
      label: 'Xếp loại',
      get: (t: StaffEvalTotals) => (t.rank ? STAFF_EVAL_RANK_LABEL[t.rank] : '–')
    }
  ]
  return (
    <Card size="small" title="Kết quả đánh giá" data-testid="result-columns">
      <Table
        size="small"
        pagination={false}
        bordered
        rowKey="key"
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: '', dataIndex: 'label', key: 'label' },
          ...cols.map((c) => ({
            title: c.label,
            key: c.key,
            render: (_v: unknown, r: (typeof rows)[number]) => {
              const t = totals(c.key)
              return t ? r.get(t) : '–'
            }
          }))
        ]}
      />
      {ev.stages.FINAL?.comment && <p>Nhận xét của Hiệu trưởng: {ev.stages.FINAL.comment}</p>}
    </Card>
  )
}
