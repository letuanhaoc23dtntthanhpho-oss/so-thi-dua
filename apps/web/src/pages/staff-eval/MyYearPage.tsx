import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { App as AntdApp, Button, Card, Select, Space, Table, Typography } from 'antd'
import { PrinterOutlined } from '@ant-design/icons'
import {
  STAFF_EVAL_RANK_LABEL,
  monthsOf,
  periodLabel,
  vnMonthKey,
  type StaffEvalRank,
  type SummaryDecision,
  type SummaryMonth
} from '@sotd/shared'
import { useSelfRank, useYear } from '../../api/staff-eval-summary'
import { QueryErrorResult } from '../../components/QueryState'
import { errorMessage } from '../../lib/errors'
import { AppealSection } from './AppealSection'
import { StatusTag } from './StatusTag'
import { fmt, monthLabel } from './format'
import { MONTH_STATE_LABEL, RANK_SHORT_LABEL, selfRankOptions } from './summary-model'

const isYear = (s: string | null): s is string => !!s && /^\d{4}$/.test(s)

function DecisionLine({ decision }: { decision: SummaryDecision | null }) {
  if (!decision) return <Typography.Text type="secondary">Chưa chốt</Typography.Text>
  return (
    <span>
      <strong>{STAFF_EVAL_RANK_LABEL[decision.rank]}</strong>
      {decision.outdated && (
        <>
          {' '}
          <StatusTag tone="warning">Dữ liệu tháng đã đổi sau khi chốt</StatusTag>
        </>
      )}
      {decision.reason && <div style={{ color: 'rgba(0,0,0,0.65)' }}>Lý do: {decision.reason}</div>}
    </span>
  )
}

/** "Cả năm của tôi": điểm 12 tháng, quý, tự xếp loại, kết quả, kiến nghị. */
export function MyYearPage() {
  const { message } = AntdApp.useApp()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const thisYear = vnMonthKey(new Date()).slice(0, 4)
  const nam = params.get('nam')
  const year = isYear(nam) ? nam : thisYear
  const q = useYear(year)
  const selfRank = useSelfRank()
  const [pick, setPick] = useState<StaffEvalRank | null>(null)
  const d = q.data

  if (q.error) return <QueryErrorResult error={q.error} onRetry={() => void q.refetch()} />

  const years = [thisYear, String(Number(thisYear) - 1)]
  const monthOf = (m: string): SummaryMonth | undefined => d?.months.find((x) => x.month === m)
  const rankValue = pick ?? d?.selfRank ?? undefined
  const allowed = selfRankOptions(d?.schoolRank ?? null, d?.isPrincipal ?? false)

  const saveSelf = async () => {
    if (!pick) return
    try {
      await selfRank.mutateAsync({ year, rank: pick })
      setPick(null)
      void message.success('Đã lưu mức tự xếp loại')
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small" loading={q.isLoading}>
        <Space wrap align="center">
          <label htmlFor="year-pick">Năm</label>
          <Select
            id="year-pick"
            style={{ width: 120 }}
            value={year}
            options={years.map((y) => ({ value: y, label: y }))}
            onChange={(v) => {
              const next = new URLSearchParams(params)
              next.set('nam', v)
              setParams(next, { replace: true })
              setPick(null)
            }}
          />
          <Button
            icon={<PrinterOutlined />}
            onClick={() =>
              void navigate(
                `/in/danh-gia/nam?${new URLSearchParams({ nam: year, ...(d ? { nguoi: d.userId } : {}) }).toString()}`
              )
            }
          >
            In Mẫu 02
          </Button>
        </Space>
        {d && (
          <div style={{ marginTop: 12, fontSize: 16 }}>
            <div>
              Điểm trung bình cả năm: <strong>{fmt(d.average)}</strong> ({d.monthCount}/12 tháng)
            </div>
            <Typography.Text type="secondary">
              Tháng không có phiếu hoặc không đánh giá thì không tính vào trung bình.
              {d.isPrincipal && ' Hiệu trưởng: điểm là điểm tự chấm, cấp trên xếp loại.'}
            </Typography.Text>
          </div>
        )}
      </Card>

      {d &&
        [0, 1, 2, 3].map((i) => {
          const quarter = d.quarters[i]
          const period = quarter?.period ?? `${year}-Q${i + 1}`
          const months = monthsOf(period)
          return (
            <Card key={period} size="small" title={periodLabel(period)}>
              <Table<string>
                size="small"
                pagination={false}
                rowKey={(m) => m}
                dataSource={months}
                scroll={{ x: 'max-content' }}
                columns={[
                  {
                    title: 'Tháng',
                    key: 'm',
                    render: (_v, m) => (
                      <Button
                        type="link"
                        style={{ padding: 0 }}
                        onClick={() =>
                          void navigate(
                            `/danh-gia/phieu-cua-toi?${new URLSearchParams({ thang: m }).toString()}`
                          )
                        }
                      >
                        {monthLabel(m)}
                      </Button>
                    )
                  },
                  {
                    title: 'Trạng thái',
                    key: 's',
                    render: (_v, m) => MONTH_STATE_LABEL[monthOf(m)?.state ?? 'NONE']
                  },
                  {
                    title: 'Điểm',
                    key: 't',
                    align: 'right',
                    render: (_v, m) => fmt(monthOf(m)?.total)
                  },
                  {
                    title: 'Xếp loại',
                    key: 'r',
                    render: (_v, m) => {
                      const r = monthOf(m)?.rank
                      return r ? RANK_SHORT_LABEL[r] : '–'
                    }
                  }
                ]}
              />
              <div style={{ marginTop: 8 }}>
                Trung bình quý: <strong>{fmt(quarter?.average)}</strong> ({quarter?.monthCount ?? 0}
                /3 tháng)
              </div>
              <div>
                Kết quả: <DecisionLine decision={quarter?.decision ?? null} />
              </div>
              {/* Luôn gắn: kiến nghị đã gửi (và câu trả lời) vẫn đọc được sau khi kết quả được bỏ chốt */}
              <AppealSection match={{ kind: 'SUMMARY', period }} />
            </Card>
          )
        })}

      {d && (
        <Card size="small" title={`Cả năm ${year}`}>
          <div>
            Kết quả: <DecisionLine decision={d.decision} />
          </div>
          {d.schoolRank && (
            <div style={{ marginTop: 4 }}>
              Nhà trường xếp loại: <strong>{STAFF_EVAL_RANK_LABEL[d.schoolRank]}</strong>.
              {d.isPrincipal && ' Bạn không tự xếp cao hơn mức này.'}
            </div>
          )}
          {d.canSelfRank ? (
            <Space wrap align="end" style={{ marginTop: 12 }}>
              <div>
                <label htmlFor="self-rank">Bạn tự xếp loại năm {year}</label>
                <br />
                <Select
                  id="self-rank"
                  style={{ width: 280 }}
                  placeholder="Chọn mức"
                  value={rankValue}
                  options={(['EXCELLENT', 'GOOD', 'COMPLETED', 'FAILED'] as const).map((r) => ({
                    value: r,
                    label: STAFF_EVAL_RANK_LABEL[r],
                    disabled: !allowed.includes(r)
                  }))}
                  onChange={(v) => setPick(v)}
                />
              </div>
              <Button
                type="primary"
                disabled={!pick}
                loading={selfRank.isPending}
                onClick={() => void saveSelf()}
              >
                Lưu mức tự xếp loại
              </Button>
            </Space>
          ) : (
            d.selfRank && (
              <div style={{ marginTop: 8 }}>
                Bạn đã tự xếp loại: <strong>{STAFF_EVAL_RANK_LABEL[d.selfRank]}</strong>
              </div>
            )
          )}
          <AppealSection match={{ kind: 'SUMMARY', period: year }} />
        </Card>
      )}
    </Space>
  )
}
