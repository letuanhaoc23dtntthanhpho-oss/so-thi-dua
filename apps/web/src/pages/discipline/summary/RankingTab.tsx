import { Alert, Form, Select, Tag, Typography } from 'antd'
import { useState } from 'react'
import { DEFAULT_PAGE_SIZE, dayKeyText, type WeeklyRankingDto } from '@sotd/shared'
import { useReportWeeks, useWeeklyRanking } from '../../../api/reports'
import { AnimatedNumber, StaggerRows } from '../../../components/motion'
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

type Group = WeeklyRankingDto['groups'][number]
type RankRow = Group['rows'][number]

function GroupTable({
  group,
  categories
}: {
  group: Group
  categories: WeeklyRankingDto['categories']
}) {
  // Mỗi nhóm (THCS/THPT) phân trang riêng, phía client.
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)
  const columns: DataColumn<RankRow>[] = [
    {
      title: 'Hạng',
      key: 'rank',
      render: (_v, r) => (r.rank <= 3 ? <Tag color={RANK_COLORS[r.rank]}>{r.rank}</Tag> : r.rank)
    },
    { title: 'Lớp', dataIndex: 'className', key: 'className' },
    ...categories.map((c): DataColumn<RankRow> => ({
      title: c.name,
      key: c.id,
      render: (_v, r) => <AnimatedNumber value={r.deductions[c.id] ?? 0} />
    })),
    {
      title: 'Tổng trừ',
      key: 'total',
      render: (_v, r) => (
        <strong>
          <AnimatedNumber value={r.total} />
        </strong>
      )
    }
  ]
  return (
    <section aria-label={group.label} style={{ marginBottom: 16 }}>
      <Typography.Title level={5}>{group.label}</Typography.Title>
      <DataTable<RankRow>
        rows={group.rows}
        rowKey={(r) => r.classId}
        columns={columns}
        page={page}
        pageSize={pageSize}
        onPageChange={(p, s) => {
          setPage(s === pageSize ? p : 1)
          setPageSize(s)
        }}
        cardTitle={(r) => `${r.rank}. ${r.className}`}
      />
    </section>
  )
}

/** Xếp hạng tuần theo tổng điểm trừ, tách THCS / THPT / Khác (D-96). */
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
  const q = useWeeklyRanking(week)

  if (weeksQ.isError) {
    return <QueryErrorResult error={weeksQ.error} onRetry={() => void weeksQ.refetch()} />
  }

  const groups = q.data?.groups ?? []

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
            data-guide="summary.week"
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
          title={`Hệ thống chỉ giữ điểm từ ngày ${dayKeyText(weeks.keptFrom)}. Hãy Xuất Excel nếu cần lưu lâu dài.`}
        />
      )}
      <ResultPanel
        exportGuide="summary.export"
        exportHref={week ? exportUrl('/reports/weekly/export', { weekStart: week }) : undefined}
      >
        {q.error ? (
          <QueryErrorResult error={q.error} onRetry={() => void q.refetch()} />
        ) : q.isLoading || weeksQ.isLoading ? (
          <DataTable<RankRow>
            rows={[]}
            rowKey={(r) => r.classId}
            columns={[]}
            loading
            page={1}
            pageSize={DEFAULT_PAGE_SIZE}
            onPageChange={() => undefined}
          />
        ) : groups.length === 0 ? (
          <Typography.Text type="secondary">Tuần này chưa có lớp để xếp hạng</Typography.Text>
        ) : (
          <StaggerRows
            deps={[week, q.data]}
            selector=".ant-table-tbody > tr.ant-table-row"
            skipFirst={false}
          >
            {groups.map((g) => (
              <GroupTable key={g.key} group={g} categories={q.data?.categories ?? []} />
            ))}
          </StaggerRows>
        )}
      </ResultPanel>
    </div>
  )
}
