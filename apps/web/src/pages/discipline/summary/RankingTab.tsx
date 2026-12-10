import { Alert, Form, Select } from 'antd'
import { dayKeyText, type ClassReportRowDto } from '@sotd/shared'
import { Tag } from 'antd'
import { useReportWeeks, useWeeklyReport } from '../../../api/reports'
import { QueryErrorResult } from '../../../components/QueryState'
import {
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues
} from '../../../components/table'

interface RankFilters extends FilterValues {
  tuan?: string
}
const DEFAULTS: RankFilters = { tuan: '' }
const RANK_COLORS: Record<number, string> = { 1: 'gold', 2: 'default', 3: 'orange' }

const columns: DataColumn<ClassReportRowDto>[] = [
  {
    title: 'Hạng',
    key: 'rank',
    render: (_v, r) => (r.rank <= 3 ? <Tag color={RANK_COLORS[r.rank]}>{r.rank}</Tag> : r.rank)
  },
  { title: 'Lớp', dataIndex: 'className', key: 'className' },
  { title: 'GVCN', key: 'teacher', render: (_v, r) => r.homeroomTeacherName ?? '—' },
  { title: 'Lớp học', dataIndex: 'classScore', key: 'classScore' },
  { title: 'Khu vực', dataIndex: 'areaScore', key: 'areaScore' },
  { title: 'Kí túc', dataIndex: 'dormScore', key: 'dormScore' },
  { title: 'Tổng điểm', key: 'total', render: (_v, r) => <strong>{r.total}</strong> }
]

/** Xếp hạng tuần toàn trường (D-80). */
export function RankingTab() {
  const state = useTableState<RankFilters>(DEFAULTS)
  const weeksQ = useReportWeeks()
  const weeks = weeksQ.data
  const wanted = state.filters.tuan
  const week = weeks
    ? weeks.weeks.some((w) => w.weekStart === wanted)
      ? (wanted as string)
      : weeks.defaultWeek
    : null
  const q = useWeeklyReport(week)

  if (weeksQ.isError) {
    return <QueryErrorResult error={weeksQ.error} onRetry={() => void weeksQ.refetch()} />
  }

  return (
    <div>
      <SearchPanel<RankFilters>
        initialValues={{ tuan: week ?? '' }}
        defaultValues={{ tuan: weeks?.defaultWeek ?? '' }}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="tuan" label="Tuần">
          <Select
            aria-label="Tuần"
            loading={weeksQ.isLoading}
            options={(weeks?.weeks ?? []).map((w) => ({
              value: w.weekStart,
              label:
                `Tuần ${dayKeyText(w.weekStart).slice(0, 5)} – ${dayKeyText(w.weekEnd)}` +
                (w.isCurrent ? ' (tuần này)' : '')
            }))}
          />
        </Form.Item>
      </SearchPanel>
      {weeks && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={`Hệ thống chỉ giữ điểm từ ngày ${dayKeyText(weeks.keptFrom)}. Hãy Xuất Excel nếu cần lưu lâu dài.`}
        />
      )}
      {q.data && q.data.openAppeals > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={`Còn ${q.data.openAppeals} đề nghị xem lại đang chờ xử lý — điểm tuần này có thể còn thay đổi.`}
        />
      )}
      <ResultPanel
        exportHref={week ? exportUrl('/reports/weekly/export', { weekStart: week }) : undefined}
      >
        <DataTable<ClassReportRowDto>
          rows={q.data?.rows ?? []}
          rowKey={(r) => r.classId}
          columns={columns}
          loading={weeksQ.isLoading || q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          emptyText="Tuần này chưa có điểm để xếp hạng"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          cardTitle={(r) => `${r.rank}. ${r.className}`}
        />
      </ResultPanel>
    </div>
  )
}
