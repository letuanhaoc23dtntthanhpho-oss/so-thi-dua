import { monthsOf, type StaffEvalRank, type StaffEvalYearDto } from '@sotd/shared'
import { fmt } from '../format'
import { PrintHead, PrintSign, SCHOOL_LINE } from './PrintShell'

const RANK_TEXT: Record<StaffEvalRank, string> = {
  EXCELLENT: 'Hoàn thành xuất sắc nhiệm vụ',
  GOOD: 'Hoàn thành tốt nhiệm vụ',
  COMPLETED: 'Hoàn thành nhiệm vụ',
  FAILED: 'Không hoàn thành nhiệm vụ'
}
const RANKS = ['EXCELLENT', 'GOOD', 'COMPLETED', 'FAILED'] as const
const ROMAN = ['I', 'II', 'III', 'IV'] as const
const MONTH_NOTE = {
  NONE: 'Chưa có phiếu',
  EXCLUDED: 'Không đánh giá',
  PENDING: 'Chưa duyệt',
  APPROVED: '',
  SELF_ONLY: 'Điểm tự chấm'
} as const

const two = (n: number) => String(n).padStart(2, '0')
const avgNote = (n: number) =>
  n > 0 ? `Bằng điểm trung bình cộng của ${two(n)} tháng` : 'Chưa có tháng nào có điểm'

function RankList({ picked }: { picked: StaffEvalRank | null }) {
  return (
    <>
      {RANKS.map((r) => (
        <p key={r} className="pp-rank">
          <span className="pp-box">{picked === r ? '☑' : '☐'}</span> {RANK_TEXT[r]}
        </p>
      ))}
    </>
  )
}

/** Một phiếu Mẫu 02: xếp loại chất lượng cả năm. */
export function YearForm({ dto }: { dto: StaffEvalYearDto }) {
  const monthKeys = monthsOf(dto.year)
  const byMonth = new Map(dto.months.map((m) => [m.month, m]))
  const principalName = dto.isPrincipal ? '' : (dto.principalName ?? '')
  return (
    <section className="pp-sheet" aria-label={`Phiếu xếp loại ${dto.fullName}`}>
      {/* Cấp trên xếp loại Hiệu trưởng ngoài hệ thống: phiếu không bao giờ có kết quả để chờ. */}
      {!dto.decision && !dto.isPrincipal && (
        <div className="pp-draft">BẢN NHÁP – CHƯA CHỐT XẾP LOẠI</div>
      )}
      <PrintHead />
      <h1 className="pp-title">PHIẾU XẾP LOẠI CHẤT LƯỢNG CÁN BỘ, VIÊN CHỨC</h1>
      <p className="pp-sub">Năm {dto.year}</p>
      <p className="pp-field">Họ và tên: {dto.fullName}</p>
      <p className="pp-field">Chức vụ, chức danh: {dto.positionName ?? ''}</p>
      <p className="pp-field">
        Đơn vị công tác: Tổ: {dto.departmentName ?? '……………'}, {SCHOOL_LINE}
      </p>

      <p className="pp-sec">I. TỔNG HỢP KẾT QUẢ THEO DÕI, ĐÁNH GIÁ</p>
      <table className="pp-table">
        <colgroup>
          <col style={{ width: '22%' }} />
          <col style={{ width: '24%' }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>Tháng</th>
            <th>Tổng điểm theo dõi, đánh giá</th>
            <th>Ghi chú</th>
          </tr>
        </thead>
        <tbody>
          {ROMAN.flatMap((q, qi) => {
            const quarter = dto.quarters[qi]
            return [
              ...monthKeys.slice(qi * 3, qi * 3 + 3).map((key) => {
                const m = byMonth.get(key)
                const has = m && (m.state === 'APPROVED' || m.state === 'SELF_ONLY')
                return (
                  <tr key={key}>
                    <td className="pp-num">{Number(key.slice(5))}</td>
                    <td className="pp-num">{has ? fmt(m.total, '') : ''}</td>
                    <td>{MONTH_NOTE[m?.state ?? 'NONE']}</td>
                  </tr>
                )
              }),
              <tr key={q} className="pp-b">
                <td className="pp-num">Quý {q}</td>
                <td className="pp-num">{fmt(quarter?.average ?? null, '')}</td>
                <td>{avgNote(quarter?.monthCount ?? 0)}</td>
              </tr>
            ]
          })}
          <tr className="pp-b">
            <td>Tổng điểm trung bình cả năm</td>
            <td className="pp-num">{fmt(dto.average, '')}</td>
            <td>{avgNote(dto.monthCount)}</td>
          </tr>
        </tbody>
      </table>

      <div className="pp-keep">
        <p className="pp-sec">II. CÁN BỘ, VIÊN CHỨC TỰ ĐÁNH GIÁ, XẾP LOẠI CHẤT LƯỢNG</p>
        <RankList picked={dto.selfRank} />
      </div>
      <div className="pp-keep">
        <p className="pp-sec">
          III. KẾT QUẢ XẾP LOẠI CHẤT LƯỢNG CỦA CẤP CÓ THẨM QUYỀN ĐỐI VỚI CÁN BỘ, VIÊN CHỨC
        </p>
        <RankList picked={dto.decision?.rank ?? null} />
      </div>
      <div className="pp-keep">
        <p className="pp-sec">IV. ĐỀ XUẤT PHƯƠNG ÁN XỬ LÝ</p>
        <div className="pp-dots" />
        <div className="pp-dots" />
      </div>
      <PrintSign personName={dto.fullName} principalName={principalName} />
    </section>
  )
}
