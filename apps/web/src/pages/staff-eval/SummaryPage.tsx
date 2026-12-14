import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Alert, App as AntdApp, Button, Card, Checkbox, Input, Select, Space, Tooltip } from 'antd'
import { DownloadOutlined, PrinterOutlined } from '@ant-design/icons'
import {
  STAFF_EVAL_RANKS,
  STAFF_EVAL_RANK_LABEL,
  SUGGEST_NOTE_LABEL,
  isPeriodKey,
  isYearPeriod,
  periodLabel,
  quarterOf,
  vnMonthKey,
  type QuotaScope,
  type StaffEvalSummaryRowDto
} from '@sotd/shared'
import {
  summaryExportUrl,
  useDecide,
  useSummaries,
  useUndecide
} from '../../api/staff-eval-summary'
import { useAuth } from '../../auth/AuthProvider'
import { ApiError } from '../../api/client'
import { DataTable, type DataColumn, type RowAction } from '../../components/table'
import { errorMessage } from '../../lib/errors'
import { PeriodSettingCard } from './PeriodSettingCard'
import { QuotaCards } from './QuotaCards'
import { ReasonModal } from './ReasonModal'
import { StatusTag } from './StatusTag'
import { LeaveGuard } from './unsaved'
import { fmt } from './format'
import {
  MONTH_STATE_LABEL,
  RANK_SHORT_LABEL,
  chosenRank,
  closeMonthLabel,
  decidableKeys,
  hasUnsavedChoices,
  liveScopes,
  planDecide,
  pruneChoices,
  reasonRequired,
  missingReason,
  selectableRanks,
  setRank,
  setReason,
  summarizeDecide,
  type Choices
} from './summary-model'

/** Kỳ chọn được: 4 quý và cả năm, của năm nay và năm trước. */
export function periodOptions(now = new Date()) {
  const year = Number(vnMonthKey(now).slice(0, 4))
  return [year, year - 1].flatMap((y) =>
    [`${y}-Q4`, `${y}-Q3`, `${y}-Q2`, `${y}-Q1`, `${y}`].map((p) => ({
      value: p,
      label: periodLabel(p)
    }))
  )
}

const detailsOf = (e: unknown) =>
  e instanceof ApiError ? (e.details as Record<string, unknown> | undefined) : undefined

/** Lỗi kèm tên những người liên quan nếu máy chủ trả `details.names`. */
function errorWithNames(e: unknown): string {
  const names = detailsOf(e)?.names
  return Array.isArray(names) && names.length > 0
    ? `${errorMessage(e)}: ${names.join(', ')}`
    : errorMessage(e)
}

const monthCell = (m: { state: keyof typeof MONTH_STATE_LABEL; total: number | null }) =>
  m.total !== null ? fmt(m.total) : m.state === 'NONE' ? '–' : MONTH_STATE_LABEL[m.state]

/** "Xếp loại quý, năm": tổ trưởng, PHT xem; Hiệu trưởng chốt. */
export function SummaryPage() {
  const { me } = useAuth()
  const { modal, message } = AntdApp.useApp()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const ky = params.get('ky')
  const period = ky && isPeriodKey(ky) ? ky : quarterOf(vnMonthKey(new Date()))
  const departmentId = params.get('to') ?? undefined
  const isPrincipal = me?.capabilities.approveStaffEval ?? false
  const q = useSummaries(period, undefined)
  const decide = useDecide()
  const undecide = useUndecide()
  const [choices, setChoices] = useState<Choices>({})
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [undoing, setUndoing] = useState<StaffEvalSummaryRowDto | null>(null)
  // Người máy chủ báo còn thiếu lý do (`reason_required`): hiện ô lý do cho đúng những người này.
  const [forced, setForced] = useState<ReadonlySet<string>>(new Set())
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const data = q.data
  const allRows = useMemo(() => data?.rows ?? [], [data])
  const rows = useMemo(
    () => (departmentId ? allRows.filter((r) => r.departmentId === departmentId) : allRows),
    [allRows, departmentId]
  )
  const year = isYearPeriod(period)
  const closable = data?.closable ?? false
  // Đang hiện dữ liệu của kỳ trước trong lúc tải kỳ mới: không cho chọn, không cho chốt.
  const stale = q.isPlaceholderData
  const canChoose = isPrincipal && closable
  const unsaved = isPrincipal && hasUnsavedChoices(choices, allRows)

  // Người vừa chốt (dữ liệu mới về) thì bỏ khỏi lựa chọn; lựa chọn của người khác còn nguyên.
  useEffect(() => {
    setChoices((c) => pruneChoices(c, allRows))
    setSelected((s) => {
      const ok = new Set(decidableKeys(allRows, true))
      const next = new Set([...s].filter((k) => ok.has(k)))
      return next.size === s.size ? s : next
    })
    setForced((f) => {
      const open = new Set(allRows.filter((r) => !r.decision).map((r) => r.key))
      const next = new Set([...f].filter((k) => open.has(k)))
      return next.size === f.size ? f : next
    })
  }, [allRows])

  const scopes: QuotaScope[] = useMemo(
    () => (data && isPrincipal ? liveScopes(allRows, choices, data.setting.quotaPct) : []),
    [data, isPrincipal, allRows, choices]
  )

  const setParam = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
    setPaging((p) => ({ ...p, page: 1 }))
  }
  const changePeriod = (v: string) => {
    const go = () => {
      setChoices({})
      setSelected(new Set())
      setForced(new Set())
      setParam('ky', v)
    }
    if (!hasUnsavedChoices(choices, allRows)) return go()
    modal.confirm({
      title: 'Bỏ các mức đã chọn?',
      content: 'Bạn đã chọn mức khác gợi ý nhưng chưa chốt. Đổi kỳ sẽ bỏ các lựa chọn này.',
      okText: 'Đổi kỳ',
      cancelText: 'Ở lại',
      onOk: go
    })
  }

  const doDecide = () => {
    if (stale) return
    const plan = planDecide(allRows, selected, choices, forced)
    if (!plan.ok) {
      void message.error(`Cần ghi lý do cho: ${plan.missing.join(', ')}`)
      return
    }
    if (plan.items.length === 0) return
    const send = async (acceptOverQuota: boolean) => {
      try {
        await decide.mutateAsync({ period, items: plan.items, acceptOverQuota })
        const done = new Set(plan.items.map((i) => i.userId))
        setSelected(new Set())
        setChoices((c) =>
          Object.fromEntries(
            Object.entries(c).filter(
              ([k]) => !done.has(allRows.find((r) => r.key === k)?.userId ?? '')
            )
          )
        )
        void message.success(`Đã chốt ${plan.items.length} người`)
      } catch (e) {
        const over = detailsOf(e)?.scopes as QuotaScope[] | undefined
        if (e instanceof ApiError && e.code === 'reason_required') {
          const names = detailsOf(e)?.names
          const list = Array.isArray(names) ? names.map(String) : []
          const keys = allRows.filter((r) => list.includes(r.fullName)).map((r) => r.key)
          setForced((f) => new Set([...f, ...keys]))
          void message.error(errorWithNames(e))
          return
        }
        if (e instanceof ApiError && e.code === 'quota_exceeded' && !acceptOverQuota) {
          modal.confirm({
            title: 'Vượt chỉ tiêu xuất sắc',
            content: (
              <div>
                <p>Vượt chỉ tiêu ở:</p>
                <ul>
                  {(over ?? []).map((s) => (
                    <li key={s.name}>
                      {s.name}: {s.excellent} người xuất sắc, tối đa {s.max}
                    </li>
                  ))}
                </ul>
                <p>Vẫn chốt?</p>
              </div>
            ),
            okText: 'Vẫn chốt',
            cancelText: 'Xem lại',
            onOk: () => send(true)
          })
        } else {
          void message.error(errorWithNames(e))
        }
      }
    }
    const sum = summarizeDecide(
      allRows,
      new Set(rows.map((r) => r.key)),
      plan.items,
      data?.months[data.months.length - 1]
    )
    const lastLabel = closeMonthLabel(data?.months ?? []).split('/')[0] ?? ''
    modal.confirm({
      title: `Chốt ${plan.items.length} người?`,
      content: (
        <div>
          <p>
            Kết quả {periodLabel(period)} sẽ được ghi chính thức. Chỉ Hiệu trưởng bỏ chốt được và
            phải ghi lý do.
          </p>
          <ul
            aria-label="Danh sách người sẽ chốt"
            tabIndex={0}
            style={{ maxHeight: 220, overflowY: 'auto', margin: 0, paddingInlineStart: 20 }}
          >
            {sum.lines.map((l) => (
              <li key={l.name}>
                {l.name} — {STAFF_EVAL_RANK_LABEL[l.rank]}
              </li>
            ))}
          </ul>
          {sum.outside > 0 && (
            <p style={{ marginTop: 8 }}>
              <strong>{sum.outside} người</strong> trong số này đang ngoài bộ lọc tổ nên không hiện
              trong bảng.
            </p>
          )}
          {sum.noLastMonth.length > 0 && (
            <p style={{ marginTop: 8 }}>
              {sum.noLastMonth.join(', ')} chưa có phiếu tháng {lastLabel}, điểm sẽ không tính tháng
              này.
            </p>
          )}
        </div>
      ),
      okText: `Chốt ${plan.items.length} người`,
      cancelText: 'Hủy',
      onOk: () => send(false)
    })
  }

  const doUndecide = async (reason: string) => {
    if (!undoing?.userId) return
    try {
      await undecide.mutateAsync({ period, userId: undoing.userId, reason })
      setUndoing(null)
      void message.success('Đã bỏ chốt')
    } catch (e) {
      void message.error(errorWithNames(e))
    }
  }

  const selectable = decidableKeys(rows, closable)
  const monthCols: DataColumn<StaffEvalSummaryRowDto>[] = year
    ? []
    : (data?.months ?? []).map((m) => ({
        title: `T${m.slice(5)}`,
        key: `m-${m}`,
        render: (_v: unknown, r: StaffEvalSummaryRowDto) => {
          const cell = r.months.find((x) => x.month === m)
          return cell ? monthCell(cell) : '–'
        }
      }))

  const muted = { color: 'rgba(0,0,0,0.65)' } as const
  const countText = (r: StaffEvalSummaryRowDto) => `${r.monthCount}/${year ? 12 : 3} tháng`

  const resultCell = (r: StaffEvalSummaryRowDto) => {
    if (r.decision) {
      return (
        <span>
          <strong>{RANK_SHORT_LABEL[r.decision.rank]}</strong>
          {r.decision.outdated && (
            <>
              {' '}
              <StatusTag tone="warning">Dữ liệu tháng đã đổi sau khi chốt</StatusTag>
            </>
          )}
          {r.decision.reason && (
            <>
              <br />
              <span style={muted}>Lý do: {r.decision.reason}</span>
            </>
          )}
          {isPrincipal && r.userId && r.userId !== me?.user.id && (
            <>
              <br />
              <Button
                size="small"
                aria-label={`Bỏ chốt ${r.fullName}`}
                disabled={stale}
                onClick={() => setUndoing(r)}
              >
                Bỏ chốt
              </Button>
            </>
          )}
        </span>
      )
    }
    const hint = isPrincipal && r.suggestion && (
      <div style={{ ...muted, fontSize: 12 }}>
        Gợi ý: {RANK_SHORT_LABEL[r.suggestion.rank]}
        {r.suggestion.note ? ` (${SUGGEST_NOTE_LABEL[r.suggestion.note]})` : ''}
      </div>
    )
    if (!isPrincipal) return 'Chưa chốt'
    if (!canChoose || !r.canDecide || !r.userId)
      return (
        <span>
          Chưa chốt
          <div style={{ ...muted, fontSize: 12 }}>
            {r.months.some((m) => m.state === 'PENDING')
              ? 'Còn tháng chờ duyệt'
              : r.average === null
                ? 'Chưa có điểm'
                : ''}
          </div>
          {hint}
        </span>
      )
    const rank = chosenRank(r, choices)
    const allowed = selectableRanks(r)
    return (
      <Space direction="vertical" size={2} style={{ width: '100%' }}>
        <Select
          aria-label={`Chọn mức cho ${r.fullName}`}
          style={{ width: 170 }}
          disabled={stale}
          value={rank ?? undefined}
          options={STAFF_EVAL_RANKS.map((x) => ({
            value: x,
            label: RANK_SHORT_LABEL[x],
            title: STAFF_EVAL_RANK_LABEL[x],
            disabled: !allowed.includes(x)
          }))}
          onChange={(v) => {
            setChoices((c) => setRank(c, r, v))
            // Đổi mức thì yêu cầu lý do của máy chủ lần trước có thể không còn đúng.
            setForced(new Set())
          }}
        />
        {hint}
        {reasonRequired(r, choices, forced) && (
          <Input
            aria-label={`Lý do chọn mức khác gợi ý cho ${r.fullName}`}
            placeholder="Lý do (bắt buộc)"
            maxLength={500}
            disabled={stale}
            status={missingReason(r, choices, forced) ? 'error' : undefined}
            value={choices[r.key]?.reason ?? ''}
            onChange={(e) => setChoices((c) => setReason(c, r, e.target.value))}
          />
        )}
      </Space>
    )
  }

  const columns: DataColumn<StaffEvalSummaryRowDto>[] = [
    ...(canChoose
      ? [
          {
            title: 'Chọn',
            key: 'sel',
            width: 56,
            render: (_v: unknown, r: StaffEvalSummaryRowDto) =>
              r.canDecide && r.userId ? (
                <Checkbox
                  aria-label={`Chọn chốt ${r.fullName}`}
                  checked={selected.has(r.key)}
                  disabled={stale}
                  onChange={(e) =>
                    setSelected((s) => {
                      const next = new Set(s)
                      if (e.target.checked) next.add(r.key)
                      else next.delete(r.key)
                      return next
                    })
                  }
                />
              ) : null
          } as DataColumn<StaffEvalSummaryRowDto>
        ]
      : []),
    {
      title: 'Họ và tên',
      key: 'name',
      // Thẻ trên điện thoại đã có tên (và tổ, vị trí) ở tiêu đề.
      cardHidden: true,
      render: (_v, r) => (
        <span>
          <strong>{r.fullName}</strong>
          <br />
          <span style={muted}>
            {[r.departmentName, r.positionName].filter(Boolean).join(' · ') || '–'}
          </span>
        </span>
      )
    },
    ...monthCols,
    {
      title: 'Trung bình',
      key: 'avg',
      align: 'right',
      render: (_v, r) => (
        <span>
          {year ? (
            <Tooltip
              title={r.months.map((m) => `T${m.month.slice(5)}: ${monthCell(m)}`).join(' · ')}
            >
              <span tabIndex={0}>{fmt(r.average)}</span>
            </Tooltip>
          ) : (
            fmt(r.average)
          )}
          <div style={{ ...muted, fontSize: 12 }}>{countText(r)}</div>
        </span>
      )
    },
    {
      title: 'Mức theo điểm',
      key: 'score',
      render: (_v, r) => (r.scoreRank ? RANK_SHORT_LABEL[r.scoreRank] : '–')
    },
    ...(year
      ? [
          {
            title: 'Tự xếp loại',
            key: 'selfRank',
            render: (_v: unknown, r: StaffEvalSummaryRowDto) =>
              r.selfRank ? RANK_SHORT_LABEL[r.selfRank] : '–'
          } as DataColumn<StaffEvalSummaryRowDto>
        ]
      : []),
    {
      title: 'Kết quả',
      key: 'result',
      width: isPrincipal ? 200 : undefined,
      render: (_v, r) => resultCell(r)
    }
  ]

  const actions: RowAction<StaffEvalSummaryRowDto>[] | undefined = year
    ? [
        {
          key: 'print',
          label: 'In Mẫu 02',
          icon: <PrinterOutlined />,
          hidden: (r) => !r.userId,
          onClick: (r) =>
            void navigate(
              `/in/danh-gia/nam?${new URLSearchParams({ nam: period, nguoi: r.userId ?? '' }).toString()}`
            )
        }
      ]
    : undefined

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <LeaveGuard
        when={({ currentLocation, nextLocation }) =>
          unsaved && currentLocation.pathname !== nextLocation.pathname
        }
        warnUnload={unsaved}
        onDiscard={() => {
          setChoices({})
          setForced(new Set())
        }}
        okText="Rời trang"
        content="Bạn đã chọn mức khác gợi ý hoặc ghi lý do nhưng chưa chốt. Rời trang sẽ bỏ các lựa chọn này."
      />
      <Card size="small">
        <Space wrap align="center">
          <label htmlFor="sum-period">Kỳ</label>
          <Select
            id="sum-period"
            style={{ width: 180 }}
            value={period}
            options={periodOptions()}
            onChange={changePeriod}
          />
          <label htmlFor="sum-dep">Tổ</label>
          <Select
            id="sum-dep"
            allowClear
            style={{ width: 220 }}
            placeholder="Tất cả các tổ"
            value={departmentId}
            options={(data?.departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
            onChange={(v) => setParam('to', v)}
          />
          <Button
            icon={<DownloadOutlined />}
            href={summaryExportUrl(period, departmentId)}
            download
          >
            Xuất Excel
          </Button>
        </Space>
        <p style={{ margin: '8px 0 0' }}>
          Điểm của kỳ là trung bình các tháng đã được duyệt. Tháng không có phiếu hoặc không đánh
          giá thì không tính.
        </p>
      </Card>
      {data && !closable && (
        <Alert
          type="info"
          showIcon
          message={`Đến tháng ${closeMonthLabel(data.months)} mới chốt được`}
          description="Bạn vẫn xem được điểm tạm tính của các tháng đã duyệt."
        />
      )}
      {data && isPrincipal && (
        <>
          <QuotaCards
            scopes={scopes}
            pct={data.setting.quotaPct}
            extra={
              <PeriodSettingCard
                key={`${period}-${data.setting.quotaPct}-${data.setting.schoolRank}-${data.setting.quotaNote}`}
                period={period}
                setting={data.setting}
              />
            }
          />
        </>
      )}
      {canChoose && (
        <Space wrap>
          <Button
            onClick={() => setSelected(new Set(selectable))}
            disabled={selectable.length === 0 || stale}
          >
            Chọn tất cả người chốt được ({selectable.length})
          </Button>
          <Button
            type="primary"
            disabled={selected.size === 0 || stale}
            loading={decide.isPending}
            onClick={doDecide}
          >
            Chốt {selected.size} người
          </Button>
        </Space>
      )}
      <div aria-busy={stale} style={{ opacity: stale ? 0.5 : 1, transition: 'opacity 0.2s' }}>
        <DataTable<StaffEvalSummaryRowDto>
          rows={rows}
          rowKey={(r) => r.key}
          columns={columns}
          actions={actions}
          loading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          emptyText="Chưa có người nào trong kỳ này"
          page={paging.page}
          pageSize={paging.pageSize}
          onPageChange={(page, pageSize) => setPaging({ page, pageSize })}
          cardTitle={(r) => (
            <span>
              <strong>{r.fullName}</strong>
              <br />
              <span style={{ ...muted, fontSize: 12, fontWeight: 400 }}>
                {[r.departmentName, r.positionName].filter(Boolean).join(' · ') || '–'}
              </span>
            </span>
          )}
        />
      </div>
      <ReasonModal
        open={!!undoing}
        title={`Bỏ chốt ${periodLabel(period)} của ${undoing?.fullName ?? ''}?`}
        label="Lý do bỏ chốt"
        note="Lý do được lưu trong nhật ký của hệ thống."
        okText="Bỏ chốt"
        busy={undecide.isPending}
        onCancel={() => setUndoing(null)}
        onOk={(reason) => void doUndecide(reason)}
      />
    </Space>
  )
}
