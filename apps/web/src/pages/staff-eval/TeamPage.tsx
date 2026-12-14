import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  App as AntdApp,
  Button,
  Card,
  Checkbox,
  Progress,
  Select,
  Space,
  Tag,
  Typography,
  theme
} from 'antd'
import { DownloadOutlined, EditOutlined, PrinterOutlined } from '@ant-design/icons'
import {
  STAFF_EVAL_RANK_LABEL,
  STAFF_EVAL_STATUS_LABEL,
  addMonths,
  vnMonthKey,
  type StaffEvalRowDto
} from '@sotd/shared'
import { useApprove, useEvalRows } from '../../api/staff-eval'
import { monthExportUrl } from '../../api/staff-eval-summary'
import { useAuth } from '../../auth/AuthProvider'
import { DataTable, type DataColumn } from '../../components/table'
import { ApiError } from '../../api/client'
import { errorMessage } from '../../lib/errors'
import { formatVnDate } from '../../lib/format'
import { StatusTag } from './StatusTag'
import { PRINT_MAX } from './print/PrintShell'
import { fmt, isMonth, monthOptions, pickTeamMonth } from './format'

const submitted = (r: StaffEvalRowDto) => r.status !== null && r.status !== 'DRAFT'

/** "Tổ của tôi" (Hiệu trưởng: "Toàn trường"): tiến độ nộp và đánh giá từng người. */
export function TeamPage({ progressOnly = false }: { progressOnly?: boolean }) {
  const { me } = useAuth()
  const { modal, message } = AntdApp.useApp()
  const { token } = theme.useToken()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const thang = params.get('thang')
  const now = new Date()
  const cur = vnMonthKey(now)
  // Chưa chọn tháng: đến hết ngày 10 xem tháng trước nếu còn phiếu chưa duyệt.
  const prev = addMonths(cur, -1)
  const prevQ = useEvalRows(prev, undefined, !isMonth(thang))
  const month = isMonth(thang) ? thang : pickTeamMonth(now, prevQ.data?.rows)
  const departmentId = params.get('to') ?? undefined
  const q = useEvalRows(month, departmentId)
  const approve = useApprove()
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const canApprove = !progressOnly && (me?.capabilities.approveStaffEval ?? false)
  const rows = useMemo(() => q.data?.rows ?? [], [q.data])
  const counted = rows.filter((r) => !r.excludedReason)
  const done = counted.filter(submitted).length
  const approvable = rows.filter((r) => r.canApprove && r.evaluationId)
  const approved = rows.filter((r) => r.status === 'APPROVED' && r.evaluationId)
  // Trang in nhận tối đa PRINT_MAX phiếu một lượt: nhiều hơn thì tách thành nhiều lượt.
  const batches = Array.from({ length: Math.ceil(approved.length / PRINT_MAX) }, (_, i) =>
    approved.slice(i * PRINT_MAX, (i + 1) * PRINT_MAX)
  )
  const printBatch = (batch: StaffEvalRowDto[]) =>
    void navigate(`/in/danh-gia/thang?ids=${batch.map((r) => r.evaluationId).join(',')}`, {
      state: {
        names: Object.fromEntries(batch.map((r) => [r.evaluationId as string, r.fullName]))
      }
    })
  const setParam = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
    setSelected(new Set())
  }

  const toggle = (r: StaffEvalRowDto, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s)
      if (!r.evaluationId) return next
      if (on) next.add(r.evaluationId)
      else next.delete(r.evaluationId)
      return next
    })

  const doApprove = () => {
    const items = approvable
      .filter((r) => r.evaluationId && selected.has(r.evaluationId))
      .map((r) => ({ id: r.evaluationId as string, baseRevision: r.revision ?? 0 }))
    if (items.length === 0) return
    modal.confirm({
      title: `Duyệt ${items.length} phiếu?`,
      content: 'Phiếu đã duyệt bị khóa; chỉ Hiệu trưởng mở lại được và phải ghi lý do.',
      okText: `Duyệt ${items.length} phiếu`,
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await approve.mutateAsync({ items })
          setSelected(new Set())
          void message.success(`Đã duyệt ${items.length} phiếu`)
        } catch (e) {
          const names =
            e instanceof ApiError
              ? (e.details as { names?: string[] } | undefined)?.names
              : undefined
          void message.error(
            names?.length ? `${errorMessage(e)}: ${names.join(', ')}` : errorMessage(e)
          )
        }
      }
    })
  }

  const columns: DataColumn<StaffEvalRowDto>[] = [
    ...(canApprove
      ? [
          {
            title: 'Chọn',
            key: 'sel',
            width: 64,
            render: (_v: unknown, r: StaffEvalRowDto) =>
              r.canApprove && r.evaluationId ? (
                <Checkbox
                  aria-label={`Chọn duyệt ${r.fullName}`}
                  checked={selected.has(r.evaluationId)}
                  onChange={(e) => toggle(r, e.target.checked)}
                />
              ) : null
          } as DataColumn<StaffEvalRowDto>
        ]
      : []),
    {
      title: 'Họ và tên',
      key: 'name',
      dataIndex: 'fullName',
      render: (_v, r) => (
        <Space size={4} wrap>
          <strong>{r.fullName}</strong>
          {r.isLate && <StatusTag tone="error">Nộp trễ</StatusTag>}
          {r.managedOutdated && !progressOnly && (
            <StatusTag tone="warning">Số liệu cấp dưới đã đổi sau duyệt</StatusTag>
          )}
        </Space>
      )
    },
    {
      title: 'Tổ',
      key: 'dep',
      dataIndex: 'departmentName',
      render: (v: string | null) => v ?? '–'
    },
    {
      title: 'Vị trí',
      key: 'pos',
      dataIndex: 'positionName',
      render: (v: string | null) => v ?? '–'
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_v, r) =>
        r.excludedReason ? (
          <Tag>Không đánh giá</Tag>
        ) : r.status === null || r.status === 'DRAFT' ? (
          <StatusTag tone="warning">{r.status === null ? 'Chưa có phiếu' : 'Chưa nộp'}</StatusTag>
        ) : (
          <StatusTag tone={r.status === 'APPROVED' ? 'success' : 'processing'}>
            {STAFF_EVAL_STATUS_LABEL[r.status]}
          </StatusTag>
        )
    },
    {
      title: 'Việc',
      key: 'tasks',
      render: (_v, r) => (
        <span>
          {r.taskCount}
          {r.proposalCount > 0 && (
            <StatusTag tone="processing" style={{ marginInlineStart: 4 }}>
              {r.proposalCount} đề nghị
            </StatusTag>
          )}
        </span>
      )
    },
    ...(progressOnly
      ? []
      : ([
          { title: 'Tự chấm', key: 'self', align: 'right', render: (_v, r) => fmt(r.selfTotal) },
          { title: 'Tổ chấm', key: 'team', align: 'right', render: (_v, r) => fmt(r.teamTotal) },
          {
            title: 'Hiệu trưởng',
            key: 'final',
            align: 'right',
            render: (_v, r) => fmt(r.finalTotal)
          },
          {
            title: 'Xếp loại',
            key: 'rank',
            render: (_v, r) => (r.rank ? STAFF_EVAL_RANK_LABEL[r.rank] : '–')
          }
        ] as DataColumn<StaffEvalRowDto>[]))
  ]

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap align="center">
          <label htmlFor="team-month">Tháng</label>
          <Select
            id="team-month"
            style={{ width: 160 }}
            value={month}
            options={monthOptions(12, 1)}
            onChange={(v) => setParam('thang', v)}
          />
          <label htmlFor="team-dep">Tổ</label>
          <Select
            id="team-dep"
            allowClear
            style={{ width: 220 }}
            placeholder="Tất cả các tổ"
            value={departmentId}
            options={(q.data?.departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
            onChange={(v) => setParam('to', v)}
          />
          {!progressOnly && (
            <Button icon={<DownloadOutlined />} href={monthExportUrl(month, departmentId)} download>
              Xuất Excel
            </Button>
          )}
          {!progressOnly && batches.length <= 1 && (
            <Button
              icon={<PrinterOutlined />}
              disabled={approved.length === 0}
              onClick={() => batches[0] && printBatch(batches[0])}
            >
              In các phiếu đã duyệt{approved.length > 0 ? ` (${approved.length})` : ''}
            </Button>
          )}
          {!progressOnly &&
            batches.length > 1 &&
            batches.map((batch, i) => (
              <Button key={i} icon={<PrinterOutlined />} onClick={() => printBatch(batch)}>
                In phiếu {i * PRINT_MAX + 1}–{i * PRINT_MAX + batch.length}
              </Button>
            ))}
          {q.data && (
            <Typography.Text type="secondary">
              Hạn tổ đánh giá: trước ngày {formatVnDate(q.data.teamDeadline)}
            </Typography.Text>
          )}
        </Space>
        <div style={{ marginTop: 12, maxWidth: 420 }}>
          <Typography.Text>
            Đã nộp {done}/{counted.length}
          </Typography.Text>
          <Progress
            percent={counted.length ? Math.round((done / counted.length) * 100) : 0}
            aria-label={`Đã nộp ${done} trên ${counted.length}`}
            size="small"
          />
        </div>
      </Card>
      {canApprove && (
        <Space wrap>
          <Button
            onClick={() => setSelected(new Set(approvable.map((r) => r.evaluationId as string)))}
            disabled={approvable.length === 0}
          >
            Chọn tất cả phiếu duyệt được ({approvable.length})
          </Button>
          <Button
            type="primary"
            disabled={selected.size === 0}
            loading={approve.isPending}
            onClick={doApprove}
          >
            Duyệt {selected.size} phiếu đã chọn
          </Button>
        </Space>
      )}
      <DataTable<StaffEvalRowDto>
        rows={rows}
        rowKey={(r) => r.userId}
        columns={columns}
        loading={q.isLoading}
        error={q.error}
        onRetry={() => void q.refetch()}
        emptyText="Chưa có người nào trong phạm vi này"
        page={paging.page}
        pageSize={paging.pageSize}
        onPageChange={(page, pageSize) => setPaging({ page, pageSize })}
        cardTitle={(r) => (
          <Space size={4} wrap>
            <strong>{r.fullName}</strong>
            {r.isLate && <StatusTag tone="error">Nộp trễ</StatusTag>}
          </Space>
        )}
        rowStyle={(r) =>
          r.excludedReason
            ? undefined
            : r.isLate || r.status === null || r.status === 'DRAFT'
              ? { background: token.colorWarningBg }
              : undefined
        }
        actions={
          progressOnly
            ? undefined
            : [
                {
                  key: 'open',
                  label: 'Đánh giá',
                  icon: <EditOutlined />,
                  hidden: (r) => !r.canOpen || !r.evaluationId,
                  onClick: (r) =>
                    void navigate(
                      `/danh-gia/phieu/${r.evaluationId}?${new URLSearchParams({ thang: month, ...(departmentId ? { to: departmentId } : {}) }).toString()}`
                    )
                }
              ]
        }
      />
    </Space>
  )
}
