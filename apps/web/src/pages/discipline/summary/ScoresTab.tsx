import { useMemo, useState } from 'react'
import { App, Form, Input, Select, Tag } from 'antd'
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  RollbackOutlined,
  SendOutlined
} from '@ant-design/icons'
import { useSearchParams } from 'react-router'
import {
  EvaluationSource,
  addDays,
  isWeekStart,
  summaryScopeOf,
  vnDayKey,
  weekStartOf,
  type ResultAppealDto,
  type ScoreRowDto
} from '@sotd/shared'
import { useClasses } from '../../../api/classes'
import { useScoringCategories } from '../../../api/scoring-config'
import { useDeleteScore, useScoreTable, useWithdrawAppeal } from '../../../api/discipline'
import { useAuth } from '../../../auth/AuthProvider'
import {
  DayField,
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../../components/table'
import { errorMessage } from '../../../lib/errors'
import { formatVnDateTime } from '../../../lib/format'
import { formatScore } from '../content/CriteriaSheet'
import { CriterionFilter } from '../scoring/CriterionFilter'
import { AppealModal } from './AppealModal'
import { ResultDrawer } from './ResultDrawer'
import { ScoreEditModal } from './ScoreEditModal'

interface ScoreFilters extends FilterValues {
  from?: string
  to?: string
  categoryId?: string
  classId?: string
  criterionId?: string
  q?: string
  scorer?: string
  appeal?: string
}

function appealTag(a: ResultAppealDto | null, maxScore: number) {
  if (!a) return null
  if (a.status === 'OPEN') return <Tag color="gold">Đang chờ xem lại</Tag>
  if (a.status === 'ACCEPTED') {
    return (
      <Tag color="green">{`Đã chấp nhận: ${formatScore(a.newScore ?? 0)}/${formatScore(maxScore)}`}</Tag>
    )
  }
  return <Tag color="red">Bị từ chối</Tag>
}

const isReminder = (r: ScoreRowDto) => r.source === EvaluationSource.REMINDER

/** Chi tiết điểm nề nếp theo phạm vi lớp của người xem (D-80). */
export function ScoresTab() {
  const { me } = useAuth()
  const { message } = App.useApp()
  const [legacy] = useSearchParams()
  // Link cũ `?tuan=&lop=` (từ chuyển hướng /ket-qua) ⇒ khoảng ngày = tuần đó, lọc theo lớp.
  const defaults = useMemo<ScoreFilters>(() => {
    const tuan = legacy.get('tuan')
    const today = vnDayKey(new Date())
    const from = tuan !== null && isWeekStart(tuan) ? tuan : weekStartOf(today)
    const to = tuan !== null && isWeekStart(tuan) ? addDays(tuan, 6) : today
    return {
      from,
      to,
      categoryId: '',
      classId: legacy.get('lop') ?? '',
      criterionId: '',
      q: '',
      scorer: '',
      appeal: ''
    }
  }, [legacy])
  const state = useTableState<ScoreFilters>(defaults)
  const table = useScoreTable(state.params)
  const classesQ = useClasses()
  const categoriesQ = useScoringCategories()
  const withdraw = useWithdrawAppeal()
  const del = useDeleteScore()
  const [viewId, setViewId] = useState<string | null>(null)
  const [appealRow, setAppealRow] = useState<ScoreRowDto | null>(null)
  const [editRow, setEditRow] = useState<ScoreRowDto | null>(null)

  const scope = me
    ? summaryScopeOf({
        role: me.user.role,
        isRedFlag: me.user.isRedFlag,
        isDisciplineTeacher: me.user.isDisciplineTeacher,
        homeroomClassIds: me.homeroomClasses.map((c) => c.id),
        monitorClassId: null,
        classId: me.user.classId
      })
    : { kind: 'NONE' as const }
  const classOptions =
    scope.kind === 'ALL'
      ? (classesQ.data ?? []).map((c) => ({ value: c.id, label: c.name }))
      : scope.kind === 'CLASSES' && scope.classIds.length > 1
        ? me!.homeroomClasses.map((c) => ({ value: c.id, label: c.name }))
        : []
  const isStudent = me?.user.role === 'STUDENT'
  const fail = (e: unknown) => void message.error(errorMessage(e))

  const columns: DataColumn<ScoreRowDto>[] = [
    { title: 'Thời gian', key: 'time', render: (_v, r) => formatVnDateTime(r.createdAt) },
    { title: 'Nội dung', dataIndex: 'categoryName', key: 'category' },
    { title: 'Đối tượng', dataIndex: 'targetName', key: 'target' },
    { title: 'Lớp', key: 'class', render: (_v, r) => r.className ?? '—' },
    {
      title: 'Tiêu chí',
      key: 'criterion',
      render: (_v, r) => (isReminder(r) ? <Tag color="orange">Nhắc nhở</Tag> : r.criterionName)
    },
    {
      title: 'Điểm trừ',
      key: 'deduction',
      render: (_v, r) => (isReminder(r) ? '' : formatScore(r.deduction))
    },
    {
      title: 'Điểm',
      key: 'score',
      render: (_v, r) =>
        isReminder(r) ? (
          ''
        ) : (
          <>
            {`${formatScore(r.score)}/${formatScore(r.maxScore)}`}
            {r.adjustedByAppeal && <Tag color="blue">Đã sửa qua xem lại</Tag>}
          </>
        )
    },
    { title: 'Ghi chú', dataIndex: 'note', key: 'note' },
    ...(isStudent
      ? []
      : [
          { title: 'Người chấm', dataIndex: 'scorerName', key: 'scorer' } as DataColumn<ScoreRowDto>
        ]),
    { title: 'Ảnh', dataIndex: 'photoCount', key: 'photos' },
    { title: 'Đề nghị', key: 'appeal', render: (_v, r) => appealTag(r.appeal, r.maxScore) }
  ]

  const actions: RowAction<ScoreRowDto>[] = [
    { key: 'view', label: 'Xem', icon: <EyeOutlined />, onClick: (r) => setViewId(r.id) },
    {
      key: 'appeal',
      label: 'Đề nghị xem lại',
      icon: <SendOutlined />,
      guide: 'summary.appeal',
      onClick: (r) => setAppealRow(r),
      hidden: (r) => !r.canAppeal
    },
    {
      key: 'withdraw',
      label: 'Rút đề nghị',
      icon: <RollbackOutlined />,
      confirm: 'Rút đề nghị này? Có thể gửi lại trước khi hết tuần chấm.',
      onClick: (r) => {
        if (r.appeal) withdraw.mutate(r.appeal.id, { onError: fail })
      },
      hidden: (r) => !r.appeal?.canWithdraw
    },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      guide: 'summary.edit',
      onClick: (r) => setEditRow(r),
      hidden: (r) => !r.canEdit
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      danger: true,
      confirm: 'Xóa dòng điểm này?',
      onClick: (r) => del.mutate(r.id, { onError: fail }),
      hidden: (r) => !r.canDelete
    }
  ]

  return (
    <div>
      <SearchPanel<ScoreFilters>
        initialValues={state.filters}
        defaultValues={defaults}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="from" label="Từ ngày">
          <DayField label="Từ ngày" />
        </Form.Item>
        <Form.Item name="to" label="Đến ngày">
          <DayField label="Đến ngày" />
        </Form.Item>
        <Form.Item name="categoryId" label="Nội dung chấm">
          <Select
            aria-label="Nội dung chấm"
            allowClear
            placeholder="Tất cả"
            options={(categoriesQ.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
        {classOptions.length > 0 && (
          <Form.Item name="classId" label="Lớp">
            <Select
              aria-label="Lớp"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Tất cả"
              options={classOptions}
            />
          </Form.Item>
        )}
        <CriterionFilter />
        <Form.Item name="q" label="Đối tượng">
          <Input
            aria-label="Đối tượng"
            maxLength={50}
            allowClear
            placeholder="Phòng, khu vực, lớp"
          />
        </Form.Item>
        {!isStudent && (
          <Form.Item name="scorer" label="Người chấm">
            <Input aria-label="Người chấm" maxLength={50} allowClear />
          </Form.Item>
        )}
        <Form.Item name="appeal" label="Đề nghị xem lại">
          <Select
            aria-label="Đề nghị xem lại"
            allowClear
            placeholder="Tất cả"
            options={[
              { value: 'NONE', label: 'Chưa có đề nghị' },
              { value: 'OPEN', label: 'Đang chờ xem lại' },
              { value: 'ACCEPTED', label: 'Đã chấp nhận' },
              { value: 'REJECTED', label: 'Bị từ chối' }
            ]}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel exportHref={exportUrl('/discipline/scores/export', state.filterParams)}>
        <DataTable<ScoreRowDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(r) => r.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có điểm nào trong khoảng này"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          cardTitle={(r) => `${r.targetName} · ${formatVnDateTime(r.createdAt)}`}
        />
      </ResultPanel>
      <ResultDrawer id={viewId} onClose={() => setViewId(null)} />
      <AppealModal row={appealRow} onClose={() => setAppealRow(null)} />
      <ScoreEditModal row={editRow} onClose={() => setEditRow(null)} />
    </div>
  )
}
