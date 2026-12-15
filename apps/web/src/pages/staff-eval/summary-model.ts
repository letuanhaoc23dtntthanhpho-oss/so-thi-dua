import {
  ALL_STAFF_SCOPE,
  decideReasonRequired,
  failedMonths,
  quotaScopes,
  rankAbove,
  STAFF_EVAL_RANKS,
  type QuotaScope,
  type StaffEvalRank,
  type StaffEvalSummaryRowDto,
  type SummaryDecideInput,
  type SummaryMonth
} from '@sotd/shared'

// Logic chọn mức xếp loại quý/năm của Hiệu trưởng: hàm thuần, không I/O.

/** Phần người dùng đã sửa nhưng chưa chốt: key dòng ⇒ mức và lý do. Không có khóa = dùng gợi ý. */
export type Choice = { rank: StaffEvalRank; reason: string }
export type Choices = Readonly<Record<string, Choice>>

/** Mức mặc định: gợi ý của hệ thống, chưa có gợi ý thì mức theo điểm. */
export const suggestedRank = (row: StaffEvalSummaryRowDto): StaffEvalRank | null =>
  row.suggestion?.rank ?? row.scoreRank

/** Mức đang chọn (kể cả khi chưa lưu). Dòng đã chốt: mức đã chốt. */
export function chosenRank(row: StaffEvalSummaryRowDto, choices: Choices): StaffEvalRank | null {
  if (row.decision) return row.decision.rank
  return choices[row.key]?.rank ?? suggestedRank(row)
}

/** Mức được chọn: không cao hơn mức theo điểm (Điều 6). */
export function selectableRanks(row: StaffEvalSummaryRowDto): StaffEvalRank[] {
  const cap = row.scoreRank
  return STAFF_EVAL_RANKS.filter((r) => cap === null || !rankAbove(r, cap))
}

/** Khác gợi ý. */
export const differsFromSuggestion = (row: StaffEvalSummaryRowDto, choices: Choices): boolean => {
  const c = choices[row.key]
  return !!c && c.rank !== suggestedRank(row)
}

const NO_KEYS: ReadonlySet<string> = new Set()
const reasonOf = (row: StaffEvalSummaryRowDto, choices: Choices): string =>
  choices[row.key]?.reason.trim() ?? ''

/**
 * Phải ghi lý do: luật chung của `decideReasonRequired` (khác gợi ý, hoặc từ mức tốt trở lên khi có
 * tháng Không hoàn thành), hoặc máy chủ đã yêu cầu (`forced`: key những người máy chủ báo thiếu lý do).
 */
export function reasonRequired(
  row: StaffEvalSummaryRowDto,
  choices: Choices,
  forced: ReadonlySet<string> = NO_KEYS
): boolean {
  const rank = chosenRank(row, choices)
  if (!rank) return false
  return (
    forced.has(row.key) ||
    decideReasonRequired(rank, suggestedRank(row) ?? undefined, failedMonths(row.months))
  )
}

/** Phải ghi lý do mà chưa ghi. */
export const missingReason = (
  row: StaffEvalSummaryRowDto,
  choices: Choices,
  forced: ReadonlySet<string> = NO_KEYS
): boolean => reasonRequired(row, choices, forced) && reasonOf(row, choices) === ''

/** Đặt mức; chọn lại đúng gợi ý thì xóa lựa chọn (và lý do). Mức cao hơn mức theo điểm bị từ chối. */
export function setRank(
  choices: Choices,
  row: StaffEvalSummaryRowDto,
  rank: StaffEvalRank
): Choices {
  if (!selectableRanks(row).includes(rank)) return choices
  const { [row.key]: old, ...rest } = choices
  if (rank === suggestedRank(row)) return rest
  return { ...rest, [row.key]: { rank, reason: old?.reason ?? '' } }
}

/** Ghi lý do; người còn mức mặc định (chưa có lựa chọn) vẫn ghi được, vd. khi có tháng Không hoàn thành. */
export function setReason(choices: Choices, row: StaffEvalSummaryRowDto, reason: string): Choices {
  const rank = choices[row.key]?.rank ?? chosenRank(row, choices)
  return rank ? { ...choices, [row.key]: { rank, reason } } : choices
}

/** Bỏ lựa chọn của người đã chốt (dữ liệu mới về) hoặc không còn trong kỳ. */
export function pruneChoices(choices: Choices, rows: readonly StaffEvalSummaryRowDto[]): Choices {
  const open = new Set(rows.filter((r) => !r.decision).map((r) => r.key))
  const keys = Object.keys(choices)
  const kept = keys.filter((k) => open.has(k))
  return kept.length === keys.length
    ? choices
    : Object.fromEntries(kept.map((k) => [k, choices[k]!]))
}

/** Còn mức khác gợi ý hoặc lý do đã ghi mà chưa chốt (hỏi trước khi bỏ khi đổi kỳ, rời trang). */
export const hasUnsavedChoices = (
  choices: Choices,
  rows: readonly StaffEvalSummaryRowDto[]
): boolean =>
  rows.some(
    (r) => !r.decision && (differsFromSuggestion(r, choices) || reasonOf(r, choices) !== '')
  )

/**
 * Đếm chỉ tiêu theo lựa chọn chưa lưu: mức đã chốt, chưa chốt thì mức đang chọn.
 * `rows` phải là toàn trường (không theo bộ lọc tổ). Người chưa có điểm không được tính.
 */
export function liveScopes(
  rows: readonly StaffEvalSummaryRowDto[],
  choices: Choices,
  pct: number
): QuotaScope[] {
  const items = rows.flatMap((r) => {
    const rank = chosenRank(r, choices)
    return rank ? [{ group: r.quotaGroup, rank }] : []
  })
  return quotaScopes(items, pct)
}

export const overQuota = (s: QuotaScope): boolean => s.excellent > s.max
export const isSchoolScope = (s: QuotaScope): boolean => s.name === ALL_STAFF_SCOPE

/** Người chọn để chốt: đúng điều kiện, có mức. */
export function decidableKeys(
  rows: readonly StaffEvalSummaryRowDto[],
  closable: boolean
): string[] {
  return closable ? rows.filter((r) => r.canDecide && r.userId).map((r) => r.key) : []
}

export type DecidePlan =
  { ok: true; items: SummaryDecideInput['items'] } | { ok: false; missing: string[] }

/** Dựng danh sách gửi chốt. Thiếu lý do ⇒ không gửi, trả tên những người còn thiếu. */
export function planDecide(
  rows: readonly StaffEvalSummaryRowDto[],
  selected: ReadonlySet<string>,
  choices: Choices,
  forced: ReadonlySet<string> = NO_KEYS
): DecidePlan {
  const chosen = rows.filter((r) => selected.has(r.key) && r.canDecide && r.userId)
  const missing = chosen.filter((r) => missingReason(r, choices, forced)).map((r) => r.fullName)
  if (missing.length > 0) return { ok: false, missing }
  const items = chosen.flatMap((r) => {
    const rank = chosenRank(r, choices)
    if (!rank || r.average === null) return []
    const needs = reasonRequired(r, choices, forced)
    return [
      {
        userId: r.userId as string,
        rank,
        average: r.average,
        reason: needs ? reasonOf(r, choices) : null
      }
    ]
  })
  return { ok: true, items }
}

/** Mức chọn được ở ô tự xếp loại: chỉ Hiệu trưởng bị giới hạn, không tự xếp cao hơn mức của nhà trường. */
export function selfRankOptions(
  schoolRank: StaffEvalRank | null,
  isPrincipal: boolean
): StaffEvalRank[] {
  return STAFF_EVAL_RANKS.filter(
    (r) => !isPrincipal || schoolRank === null || !rankAbove(r, schoolRank)
  )
}

export type DecideSummary = {
  /** Từng người sắp chốt, theo thứ tự gửi. */
  lines: { name: string; rank: StaffEvalRank }[]
  /** Số người sẽ chốt mà đang bị bộ lọc tổ che. */
  outside: number
  /** Tên những người chưa có phiếu ở tháng cuối của kỳ (điểm không tính tháng đó). */
  noLastMonth: string[]
}

/** Nội dung hộp xác nhận chốt: ai, mức nào, ai đang ngoài bộ lọc, ai thiếu phiếu tháng cuối. */
export function summarizeDecide(
  rows: readonly StaffEvalSummaryRowDto[],
  visibleKeys: ReadonlySet<string>,
  items: SummaryDecideInput['items'],
  lastMonth: string | undefined
): DecideSummary {
  const byUser = new Map(rows.flatMap((r) => (r.userId ? [[r.userId, r] as const] : [])))
  const picked = items.flatMap((i) => {
    const r = byUser.get(i.userId)
    return r ? [{ r, rank: i.rank }] : []
  })
  return {
    lines: picked.map(({ r, rank }) => ({ name: r.fullName, rank })),
    outside: picked.filter(({ r }) => !visibleKeys.has(r.key)).length,
    noLastMonth: picked
      .filter(({ r }) => {
        const m = r.months.find((x) => x.month === lastMonth)
        return !!lastMonth && (!m || m.state === 'NONE')
      })
      .map(({ r }) => r.fullName)
  }
}

export const MONTH_STATE_LABEL: Record<SummaryMonth['state'], string> = {
  NONE: 'Chưa có phiếu',
  EXCLUDED: 'Không đánh giá',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  SELF_ONLY: 'Tự chấm'
}

/** Tháng cuối của kỳ (`MM/YYYY`): đến tháng này mới chốt được. */
export const closeMonthLabel = (months: readonly string[]): string => {
  const last = months[months.length - 1] ?? ''
  return `${last.slice(5)}/${last.slice(0, 4)}`
}

/** Nhãn mức rút gọn cho các bảng (điện thoại không đủ chỗ); kết quả, hộp thoại, phiếu in dùng tên đầy đủ. */
export const RANK_SHORT_LABEL: Record<StaffEvalRank, string> = {
  EXCELLENT: 'Xuất sắc',
  GOOD: 'Tốt',
  COMPLETED: 'Hoàn thành',
  FAILED: 'Không hoàn thành'
}
