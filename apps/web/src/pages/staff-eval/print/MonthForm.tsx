import {
  COMMON_CRITERIA,
  COMMON_GROUPS,
  type StaffEvalCriterionDef,
  type StaffEvalStageDto,
  type StaffEvaluationDto
} from '@sotd/shared'
import { fmt } from '../format'
import { PrintHead, PrintSign, SCHOOL_LINE } from './PrintShell'

const E = '…'
const f = (n: number | null | undefined) => fmt(n, E)
const pct = (n: number | null | undefined) => (n == null ? `${E}%` : `${fmt(n)}%`)

/** "Tháng 12 năm 2026". */
export const printMonthLabel = (m: string) => `Tháng ${Number(m.slice(5))} năm ${m.slice(0, 4)}`

/** Điểm một mức: số cố định hoặc khoảng `0–0,5`; nhóm có điểm lẻ thì số nguyên ghi một chữ số thập phân (2,0). */
function levelPoints(c: StaffEvalCriterionDef, min: number, max: number): string {
  const one = (n: number) =>
    c.max % 1 !== 0 && n !== 0 && Number.isInteger(n) ? n.toFixed(1).replace('.', ',') : fmt(n)
  return min === max ? one(min) : `${one(min)}–${one(max)}`
}

const GROUPS = ['I', 'II', 'III'] as const
const SUFFIX = ' (mỗi cá nhân chỉ được chọn 1 mức tương ứng)'

function Dots({ lines = 1 }: { lines?: number }) {
  return (
    <>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="pp-dots" />
      ))}
    </>
  )
}
function Text({ value, lines = 1 }: { value: string | null | undefined; lines?: number }) {
  return value?.trim() ? <div className="pp-text">{value.trim()}</div> : <Dots lines={lines} />
}

/** Một phiếu Mẫu 01 (Phụ lục II của Quy định). */
export function MonthForm({ ev, withTasks }: { ev: StaffEvaluationDto; withTasks: boolean }) {
  const approved = ev.status === 'APPROVED'
  const self = ev.stages.SELF
  const final = approved ? ev.stages.FINAL : undefined
  // Phần II: phiếu đã duyệt lấy số của Hiệu trưởng, chưa duyệt lấy số tự chấm.
  const main: StaffEvalStageDto | undefined = final ?? self
  const mt = main?.totals
  const chosen = new Map((self?.criteria ?? []).map((c) => [c.key, c]))
  const isManager = ev.formula === 'MANAGER'
  // Phiếu của Hiệu trưởng không bao giờ được duyệt trong hệ thống nên ô này tự để trống.
  const principalName = final?.savedByName ?? ''
  const opinion = ev.stages.FINAL?.comment?.trim() || ev.stages.TEAM?.comment?.trim() || ''

  const commonText = (() => {
    if (!mt) return `${E}/30 điểm`
    const own = self?.totals.common
    return final && own != null && own !== mt.common
      ? `${fmt(mt.common)}/30 điểm (tự chấm: ${fmt(own)})`
      : `${fmt(mt.common)}/30 điểm`
  })()
  const workText = (() => {
    if (!mt || mt.work == null) return `${E} điểm`
    const own = self?.totals.work
    return final && own != null && own !== mt.work
      ? `${fmt(mt.work)} điểm (tự chấm: ${fmt(own)})`
      : `${fmt(mt.work)} điểm`
  })()
  const dVal = isManager ? (mt?.d ?? ev.managedPct) : null

  const sum = (keys: string[]) =>
    keys.some((k) => chosen.has(k))
      ? keys.reduce((s, k) => s + (chosen.get(k)?.score ?? 0), 0)
      : null

  const taskRows = ev.tasks.filter((t) => t.status === 'ASSIGNED')
  const results = new Map((main?.tasks ?? []).map((t) => [t.taskId, t]))

  return (
    <>
      <section className="pp-sheet" aria-label={`Phiếu ${ev.fullName}`}>
        {!approved && !(ev.isPrincipal && ev.status !== 'DRAFT') && (
          <div className="pp-draft">BẢN NHÁP – CHƯA DUYỆT</div>
        )}
        <PrintHead />
        <h1 className="pp-title">PHIẾU THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC</h1>
        <p className="pp-sub">(Kỳ theo dõi, đánh giá: {printMonthLabel(ev.month)})</p>
        {ev.excludedReason && (
          <p className="pp-note">Tháng này không đánh giá: {ev.excludedReason}</p>
        )}
        <p className="pp-field">Họ và tên: {ev.fullName}</p>
        <p className="pp-field">Chức vụ, chức danh: {ev.positionName ?? ''}</p>
        <p className="pp-field">Đơn vị công tác: {SCHOOL_LINE}</p>

        <p className="pp-sec">I. KẾT QUẢ THEO DÕI, ĐÁNH GIÁ THEO TIÊU CHÍ CHUNG</p>
        <table className="pp-table">
          <colgroup>
            <col style={{ width: '9%' }} />
            <col />
            <col style={{ width: '12%' }} />
            <col style={{ width: '12%' }} />
          </colgroup>
          <thead>
            <tr>
              <th>TT</th>
              <th>Tiêu chí chấm điểm</th>
              <th>Điểm tối đa</th>
              <th>Điểm tự chấm</th>
            </tr>
          </thead>
          <tbody>
            <tr className="pp-idx">
              <td />
              <td>(1)</td>
              <td>(2)</td>
              <td>(3)</td>
            </tr>
            {GROUPS.map((g) => {
              const crits = COMMON_CRITERIA.filter((c) => c.group === g)
              return [
                <tr key={g} className="pp-b">
                  <td className="pp-num">{g}</td>
                  <td>{COMMON_GROUPS[g].label}</td>
                  <td className="pp-num">{fmt(COMMON_GROUPS[g].max)}</td>
                  <td className="pp-num">{fmt(sum(crits.map((c) => c.key)), '')}</td>
                </tr>,
                ...crits.flatMap((c, ci) => {
                  const pick = chosen.get(c.key)
                  return [
                    <tr key={c.key} className="pp-b">
                      <td className="pp-num">{ci + 1}</td>
                      <td>
                        {c.label}
                        {SUFFIX}
                      </td>
                      <td className="pp-num">{fmt(c.max)}</td>
                      <td className="pp-num">{pick ? fmt(pick.score) : ''}</td>
                    </tr>,
                    ...c.levels.map((l, li) => (
                      <tr key={`${c.key}.${li}`} data-level={`${c.key}:${li + 1}`}>
                        <td className="pp-num">
                          {ci + 1}.{li + 1}
                        </td>
                        <td>{l.text}</td>
                        <td className="pp-num">{levelPoints(c, l.min, l.max)}</td>
                        <td className="pp-num">{pick?.level === li + 1 ? fmt(pick.score) : ''}</td>
                      </tr>
                    ))
                  ]
                })
              ]
            })}
            <tr className="pp-b">
              <td />
              <td>Tổng cộng</td>
              <td className="pp-num">30</td>
              <td className="pp-num">{fmt(self?.totals.common ?? null, '')}</td>
            </tr>
          </tbody>
        </table>

        <p className="pp-sec">II. TỔNG HỢP KẾT QUẢ THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC</p>
        <p className="pp-line">1. Điểm tiêu chí chung: {commonText}</p>
        <p className="pp-line">2. Điểm tiêu chí kết quả thực hiện nhiệm vụ: </p>
        <p className="pp-line">
          - a là điểm tỷ lệ phần trăm (%) về số lượng kết quả thực hiện nhiệm vụ: {pct(mt?.a)}
        </p>
        <p className="pp-line">
          - b là điểm tỷ lệ phần trăm (%) về chất lượng kết quả thực hiện nhiệm vụ: {pct(mt?.b)}
        </p>
        <p className="pp-line">
          - c là điểm tỷ lệ phần trăm (%) về tiến độ kết quả thực hiện nhiệm vụ: {pct(mt?.c)}
        </p>
        <p className="pp-line">
          - d là điểm tỷ lệ phần trăm (%) về kết quả hoạt động của lĩnh vực được giao lãnh đạo, quản
          lý, phụ trách: {isManager ? pct(dVal) : `${E}%`}
        </p>
        <p className="pp-line">
          - đ là điểm tỷ lệ phần trăm (%) về khả năng tổ chức triển khai thực hiện nhiệm vụ:{' '}
          {isManager ? pct(main?.orgPct) : `${E}%`}
        </p>
        <p className="pp-line">
          - e là điểm tỷ lệ phần trăm (%) về năng lực tập hợp, đoàn kết viên chức thuộc phạm vi quản
          lý: {isManager ? pct(main?.unityPct) : `${E}%`}
        </p>
        <p className="pp-line">
          Điểm tiêu chí kết quả thực hiện nhiệm vụ (đối với VC không giữ chức vụ):{' '}
          {isManager ? `${E} điểm` : workText}
        </p>
        <p className="pp-line">
          Điểm tiêu chí kết quả thực hiện nhiệm vụ (đối với VC giữ chức vụ):{' '}
          {isManager ? workText : `${E} điểm`}
        </p>
        <p className="pp-line">
          3. Tổng điểm theo dõi, đánh giá cán bộ, viên chức: {mt ? f(mt.total) : E}
        </p>
        <p className="pp-line">4. Ưu điểm:</p>
        <Text value={ev.strengths} lines={2} />
        <p className="pp-line">5. Hạn chế, khuyết điểm:</p>
        <Text value={ev.weaknesses} lines={2} />
        <p className="pp-line">6. Ý kiến nhận xét của cấp có thẩm quyền theo dõi, đánh giá:</p>
        <Text value={opinion} lines={2} />
        <PrintSign personName={ev.fullName} principalName={principalName} />
      </section>

      {withTasks && (
        <section className="pp-sheet" aria-label={`Bảng kê công việc ${ev.fullName}`}>
          <p className="pp-sec">
            BẢNG KÊ CÔNG VIỆC – {ev.fullName} – {printMonthLabel(ev.month)}
          </p>
          <table className="pp-table pp-tasks">
            <colgroup>
              <col style={{ width: '4%' }} />
              <col />
              <col style={{ width: '7%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '8%' }} />
              {Array.from({ length: 8 }, (_, i) => (
                <col key={i} style={{ width: '4.6%' }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2}>TT</th>
                <th rowSpan={2}>Công việc</th>
                <th rowSpan={2}>Đơn vị</th>
                <th rowSpan={2}>Hệ số</th>
                <th rowSpan={2}>Giao</th>
                <th rowSpan={2}>Hoàn thành</th>
                <th colSpan={4}>Chất lượng (%)</th>
                <th colSpan={4}>Tiến độ (%)</th>
              </tr>
              <tr>
                {['100', '75', '50', '25', '100', '75', '50', '25'].map((p, i) => (
                  <th key={i}>{p}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {taskRows.length === 0 && (
                <tr>
                  <td colSpan={14}>Chưa có việc được giao</td>
                </tr>
              )}
              {taskRows.map((t, i) => {
                const r = results.get(t.id)
                const cells = r
                  ? [r.q100, r.q75, r.q50, r.q25, r.p100, r.p75, r.p50, r.p25]
                  : Array.from({ length: 8 }, () => null)
                return (
                  <tr key={t.id}>
                    <td className="pp-num">{i + 1}</td>
                    <td className="pp-name">{t.name}</td>
                    <td className="pp-num">{t.unit}</td>
                    <td className="pp-num">{fmt(t.coefficient)}</td>
                    <td className="pp-num">{fmt(t.assigned)}</td>
                    <td className="pp-num">{r ? fmt(r.done) : ''}</td>
                    {cells.map((c, j) => (
                      <td key={j} className="pp-num">
                        {c == null ? '' : fmt(c)}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
