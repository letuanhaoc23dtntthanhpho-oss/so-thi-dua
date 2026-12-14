import { round2, staffEvalRank, STAFF_EVAL_RANKS, type StaffEvalRank } from './staff-eval'

// Xếp loại quý, năm và kiến nghị (D-126): hàm thuần và kiểu DTO dùng chung API / web.
// Không đặt schema zod ở đây: web không dùng, còn `z.object()` ở cấp module làm nặng gói tải đầu.

/** `2026-Q4` (quý) hoặc `2026` (năm dương lịch). */
export function isPeriodKey(s: string): boolean {
  return /^\d{4}(-Q[1-4])?$/.test(s)
}
export const isYearPeriod = (period: string): boolean => period.length === 4

export function quarterOf(month: string): string {
  return `${month.slice(0, 4)}-Q${Math.ceil(Number(month.slice(5, 7)) / 3)}`
}

export function monthsOf(period: string): string[] {
  const year = period.slice(0, 4)
  const from = isYearPeriod(period) ? 1 : (Number(period.slice(6)) - 1) * 3 + 1
  const n = isYearPeriod(period) ? 12 : 3
  return Array.from({ length: n }, (_, i) => `${year}-${String(from + i).padStart(2, '0')}`)
}

const ROMAN = ['I', 'II', 'III', 'IV'] as const
/** "Quý IV năm 2026" / "Năm 2026". */
export function periodLabel(period: string): string {
  const year = period.slice(0, 4)
  return isYearPeriod(period)
    ? `Năm ${year}`
    : `Quý ${ROMAN[Number(period.slice(6)) - 1]} năm ${year}`
}

/** Trung bình cộng các tháng có điểm, làm tròn 2 số. Tháng không đánh giá không tính vào mẫu số. */
export function averageOf(totals: readonly (number | null)[]): {
  average: number | null
  count: number
} {
  const have = totals.filter((t): t is number => t !== null)
  if (have.length === 0) return { average: null, count: 0 }
  return { average: round2(have.reduce((s, x) => s + x, 0) / have.length), count: have.length }
}

/** 0 = cao nhất (xuất sắc) … 3 = không hoàn thành. */
export const rankOrder = (r: StaffEvalRank): number => STAFF_EVAL_RANKS.indexOf(r)
export const rankAbove = (a: StaffEvalRank, b: StaffEvalRank): boolean =>
  rankOrder(a) < rankOrder(b)

/**
 * Số người "Hoàn thành xuất sắc" tối đa (Điều 6): không quá `pct`% số người xếp "Hoàn thành tốt".
 * `goodOrAbove` = số người đạt từ mức tốt trở lên; x xuất sắc thì còn `goodOrAbove − x` người tốt.
 * Nhóm dưới 5 người được chọn 1 người.
 */
export function excellentQuota(groupSize: number, goodOrAbove: number, pct: number): number {
  if (goodOrAbove <= 0) return 0
  if (groupSize < 5) return 1
  return Math.floor((pct * goodOrAbove) / (100 + pct))
}

export type SuggestNote =
  /** Có người thuộc quyền dưới mức Hoàn thành tốt (Điều 6 khoản 2). */
  | 'HEAD'
  /** Có người thuộc quyền còn phiếu chưa duyệt trong kỳ. */
  | 'HEAD_PENDING'
  /** Trong kỳ có tháng bị xếp Không hoàn thành nhiệm vụ. */
  | 'FAILED_MONTH'
  /** Hết chỉ tiêu. */
  | 'QUOTA'
  /** Bằng điểm ở ranh giới chỉ tiêu: Hiệu trưởng chọn. */
  | 'TIE'
export const SUGGEST_NOTE_LABEL: Record<SuggestNote, string> = {
  HEAD: 'Còn người thuộc quyền dưới mức Hoàn thành tốt',
  HEAD_PENDING: 'Còn người thuộc quyền chưa duyệt xong phiếu',
  FAILED_MONTH: 'Có tháng không hoàn thành nhiệm vụ',
  QUOTA: 'Hết chỉ tiêu xuất sắc',
  TIE: 'Bằng điểm với người khác ở ranh giới chỉ tiêu'
}

/** Trong các tháng có điểm: không tháng nào, một phần, hay tất cả bị xếp Không hoàn thành nhiệm vụ. */
export type FailedMonths = 'NONE' | 'SOME' | 'ALL'
export function failedMonths(
  months: readonly { total: number | null; rank: StaffEvalRank | null }[]
): FailedMonths {
  const scored = months.filter((m) => m.total !== null)
  const failed = scored.filter((m) => m.rank === 'FAILED').length
  if (failed === 0) return 'NONE'
  return failed === scored.length ? 'ALL' : 'SOME'
}

/**
 * Mức theo điểm của kỳ. Mọi tháng có điểm đều Không hoàn thành (kể cả bị đánh dấu dù điểm cao)
 * thì cả kỳ là Không hoàn thành.
 */
export function periodScoreRank(average: number, failed: FailedMonths): StaffEvalRank {
  return failed === 'ALL' ? 'FAILED' : staffEvalRank(average)
}

/** Chốt phải ghi lý do: khác mức gợi ý, hoặc từ mức tốt trở lên khi có tháng Không hoàn thành. */
export function decideReasonRequired(
  rank: StaffEvalRank,
  suggested: StaffEvalRank | undefined,
  failed: FailedMonths
): boolean {
  return rank !== suggested || (failed !== 'NONE' && (rank === 'EXCELLENT' || rank === 'GOOD'))
}

export type SuggestInput = {
  key: string
  average: number
  group: string
  /** Điều kiện người đứng đầu về cấp dưới; người không phụ trách ai: OK. */
  head: 'OK' | 'LOW' | 'PENDING'
  failed: FailedMonths
}
export type Suggestion = { rank: StaffEvalRank; note: SuggestNote | null }

const byGroup = <T extends { group: string }>(items: readonly T[]): Map<string, T[]> => {
  const m = new Map<string, T[]>()
  for (const i of items) m.set(i.group, [...(m.get(i.group) ?? []), i])
  return m
}

/** Mức gợi ý: theo điểm, rồi lấy từ cao xuống trong chỉ tiêu của nhóm và của toàn trường. */
export function suggestRanks(items: readonly SuggestInput[], pct: number): Map<string, Suggestion> {
  const out = new Map<string, Suggestion>()
  const eligible: SuggestInput[] = []
  for (const i of items) {
    const rank = periodScoreRank(i.average, i.failed)
    if (rank !== 'EXCELLENT')
      out.set(i.key, { rank, note: i.failed === 'NONE' ? null : 'FAILED_MONTH' })
    else if (i.failed !== 'NONE') out.set(i.key, { rank: 'GOOD', note: 'FAILED_MONTH' })
    else if (i.head !== 'OK')
      out.set(i.key, { rank: 'GOOD', note: i.head === 'LOW' ? 'HEAD' : 'HEAD_PENDING' })
    else eligible.push(i)
  }
  const good = (xs: readonly SuggestInput[]) =>
    xs.filter((x) => rankOrder(periodScoreRank(x.average, x.failed)) <= rankOrder('GOOD')).length
  /** Lấy tối đa n người cao điểm nhất; cắt giữa những người bằng điểm thì không chọn ai trong số đó. */
  const take = (xs: SuggestInput[], n: number): SuggestInput[] => {
    const sorted = [...xs].sort((a, b) => b.average - a.average)
    if (sorted.length <= n) return sorted
    const edge = sorted[n]!.average
    const kept = sorted.slice(0, n).filter((x) => x.average > edge)
    for (const x of sorted.slice(kept.length))
      out.set(x.key, {
        rank: 'GOOD',
        note: kept.length < n && x.average === edge ? 'TIE' : 'QUOTA'
      })
    return kept
  }
  let picked: SuggestInput[] = []
  const all = byGroup(items)
  for (const [group, xs] of byGroup(eligible)) {
    const members = all.get(group)!
    picked = picked.concat(take(xs, excellentQuota(members.length, good(members), pct)))
  }
  for (const x of take(picked, excellentQuota(items.length, good(items), pct)))
    out.set(x.key, { rank: 'EXCELLENT', note: null })
  return out
}

export const ALL_STAFF_SCOPE = 'Toàn trường'
export type QuotaScope = {
  name: string
  size: number
  goodOrAbove: number
  max: number
  excellent: number
}

/** Đếm chỉ tiêu theo mức đã (hoặc định) chốt: dòng đầu là toàn trường, sau đó từng nhóm. */
export function quotaScopes(
  items: readonly { group: string; rank: StaffEvalRank }[],
  pct: number
): QuotaScope[] {
  const scope = (name: string, xs: readonly { rank: StaffEvalRank }[]): QuotaScope => {
    const goodOrAbove = xs.filter((x) => x.rank === 'EXCELLENT' || x.rank === 'GOOD').length
    return {
      name,
      size: xs.length,
      goodOrAbove,
      max: excellentQuota(xs.length, goodOrAbove, pct),
      excellent: xs.filter((x) => x.rank === 'EXCELLENT').length
    }
  }
  return [
    scope(ALL_STAFF_SCOPE, items),
    ...[...byGroup(items)]
      .sort(([a], [b]) => a.localeCompare(b, 'vi'))
      .map(([g, xs]) => scope(g, xs))
  ]
}

const VN = 7 * 3_600_000
/**
 * Hạn `days` ngày làm việc kể từ `from` (không tính ngày `from`; bỏ thứ Bảy, Chủ nhật; chưa trừ ngày lễ).
 * Trả thời điểm hết hạn: 00:00 giờ VN của ngày liền sau ngày làm việc cuối cùng.
 */
export function workingDaysDeadline(from: Date, days: number): Date {
  const d = new Date(from.getTime() + VN)
  d.setUTCHours(0, 0, 0, 0)
  for (let left = days; left > 0;) {
    d.setUTCDate(d.getUTCDate() + 1)
    const w = d.getUTCDay()
    if (w !== 0 && w !== 6) left--
  }
  d.setUTCDate(d.getUTCDate() + 1)
  return new Date(d.getTime() - VN)
}

/** Điều 8: gửi kiến nghị trong 5 ngày làm việc, Hiệu trưởng trả lời trong 7 ngày làm việc. */
export const APPEAL_SEND_DAYS = 5
export const APPEAL_REPLY_DAYS = 7

// ---------- DTO xếp loại ----------

export type SummaryMonthState =
  /** Không có phiếu. */
  | 'NONE'
  /** Không đánh giá tháng này. */
  | 'EXCLUDED'
  /** Có phiếu nhưng chưa duyệt: `total` luôn null. */
  | 'PENDING'
  | 'APPROVED'
  /** Chỉ phiếu Hiệu trưởng đã nộp: dùng điểm tự chấm vì cấp trên xếp loại ngoài hệ thống. */
  | 'SELF_ONLY'
export type SummaryMonth = {
  month: string
  state: SummaryMonthState
  total: number | null
  rank: StaffEvalRank | null
}

export type SummaryDecision = {
  rank: StaffEvalRank
  reason: string | null
  /** Điểm trung bình lúc chốt. */
  average: number
  decidedByName: string
  decidedAt: string
  /** Điểm trung bình hiện tại khác lúc chốt (có tháng được mở lại và sửa). */
  outdated: boolean
}

export type StaffEvalSummaryRowDto = {
  /** userId, hoặc `s:<id>` khi tài khoản đã bị xóa hẳn (chỉ còn bản chụp lúc chốt). */
  key: string
  userId: string | null
  fullName: string
  departmentId: string | null
  departmentName: string | null
  positionName: string | null
  quotaGroup: string
  months: SummaryMonth[]
  average: number | null
  monthCount: number
  /** Mức theo điểm, chưa xét chỉ tiêu. */
  scoreRank: StaffEvalRank | null
  /** Chỉ Hiệu trưởng nhận; người khác null. */
  suggestion: Suggestion | null
  /** Tự xếp loại (chỉ kỳ năm). */
  selfRank: StaffEvalRank | null
  decision: SummaryDecision | null
  /** Hiệu trưởng, chưa chốt, có điểm, không còn phiếu chờ duyệt trong kỳ. */
  canDecide: boolean
}

export type PeriodSettingDto = {
  /** 20; 25 khi cấp có thẩm quyền đồng ý (phải ghi căn cứ ở `quotaNote`). */
  quotaPct: number
  quotaNote: string | null
  /** Mức xếp loại của nhà trường, chỉ kỳ năm. */
  schoolRank: StaffEvalRank | null
}

/** `GET /staff-eval/summaries?period=&departmentId=` */
export type StaffEvalSummariesDto = {
  period: string
  months: string[]
  departments: { id: string; name: string }[]
  /** Đã đến tháng cuối của kỳ: được chốt. */
  closable: boolean
  setting: PeriodSettingDto
  rows: StaffEvalSummaryRowDto[]
  /** Chỉ Hiệu trưởng (tính trên toàn trường, không theo bộ lọc tổ): theo mức đã chốt, chưa chốt thì theo mức gợi ý. */
  scopes: QuotaScope[]
}

/** `POST /staff-eval/summaries/decide` (tất cả hoặc không). */
export type SummaryDecideInput = {
  period: string
  items: {
    userId: string
    rank: StaffEvalRank
    /** Điểm trung bình đang thấy; lệch với máy chủ ⇒ 409 `summary_outdated`. */
    average: number
    /** Bắt buộc khi khác mức gợi ý. */
    reason: string | null
  }[]
  /** false mà vượt chỉ tiêu ⇒ 409 `quota_exceeded` kèm `details.scopes`. */
  acceptOverQuota: boolean
}

/** `GET /staff-eval/summaries/mine?year=` và `GET /staff-eval/summaries/person/:userId?year=` (dùng cho Mẫu 02). */
export type StaffEvalYearDto = {
  year: string
  userId: string
  fullName: string
  departmentName: string | null
  positionName: string | null
  /** Phiếu của Hiệu trưởng: điểm tự chấm, cấp trên xếp loại. */
  isPrincipal: boolean
  principalName: string | null
  months: SummaryMonth[]
  quarters: {
    period: string
    average: number | null
    monthCount: number
    decision: SummaryDecision | null
  }[]
  average: number | null
  monthCount: number
  selfRank: StaffEvalRank | null
  /** Chính chủ, đã đến tháng 12 (hoặc năm đã qua), có ít nhất một tháng có điểm, chưa chốt. */
  canSelfRank: boolean
  schoolRank: StaffEvalRank | null
  decision: SummaryDecision | null
}

// ---------- DTO kiến nghị ----------

export type StaffEvalAppealTarget =
  | { kind: 'EVALUATION'; evaluationId: string; month: string }
  | { kind: 'SUMMARY'; summaryId: string; period: string }
/** "Phiếu tháng 12/2026" / "Xếp loại Quý IV năm 2026". */
export function appealTargetLabel(t: StaffEvalAppealTarget): string {
  return t.kind === 'EVALUATION'
    ? `Phiếu tháng ${t.month.slice(5)}/${t.month.slice(0, 4)}`
    : `Xếp loại ${periodLabel(t.period)}`
}

export type StaffEvalAppealStatus = 'OPEN' | 'ACCEPTED' | 'REJECTED'
export type StaffEvalAppealDto = {
  id: string
  target: StaffEvalAppealTarget
  userId: string | null
  fullName: string
  departmentName: string | null
  content: string
  createdAt: string
  dueAt: string
  /** Còn chờ và đã quá `dueAt`. */
  overdue: boolean
  status: StaffEvalAppealStatus
  reply: string | null
  resolvedByName: string | null
  resolvedAt: string | null
}
/** `GET /staff-eval/appeals/mine` */
export type MyStaffEvalAppealsDto = {
  items: StaffEvalAppealDto[]
  /** Kết quả còn trong hạn kiến nghị và chưa gửi kiến nghị cho lần công bố này. */
  open: { target: StaffEvalAppealTarget; deadline: string }[]
}
/** `POST /staff-eval/appeals` */
export type StaffEvalAppealCreateInput = {
  target: { kind: 'EVALUATION'; evaluationId: string } | { kind: 'SUMMARY'; summaryId: string }
  content: string
}
/** `POST /staff-eval/appeals/:id/resolve`. Chấp nhận ⇒ mở lại phiếu hoặc bỏ chốt xếp loại. */
export type StaffEvalAppealResolveInput = { accepted: boolean; reply: string }
