import { addMonths, nextMonthDeadline, vnMonthKey, type MyStaffEvaluationDto } from '@sotd/shared'

const NUM = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

/** Số kiểu Việt (dấu phẩy thập phân): 62,95. */
export function fmt(n: number | null | undefined, empty = '–'): string {
  return n === null || n === undefined || Number.isNaN(n) ? empty : NUM.format(n)
}

export const monthLabel = (m: string) => `Tháng ${m.slice(5)}/${m.slice(0, 4)}`
export const isMonth = (s: string | null): s is string => !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s)

/** Danh sách tháng chọn được: `back` tháng trước đến `forward` tháng sau tháng hiện tại. */
export function monthOptions(back = 12, forward = 1, now = new Date()) {
  const cur = vnMonthKey(now)
  const out: { value: string; label: string }[] = []
  for (let i = forward; i >= -back; i--) {
    const m = addMonths(cur, i)
    out.push({ value: m, label: monthLabel(m) })
  }
  return out
}

/** `dd/MM/yyyy` của hạn (ISO) theo giờ VN. */
export function dayOf(iso: string): number {
  return Number(new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(8, 10))
}

/**
 * Tháng mặc định của "Phiếu của tôi": còn trước hạn nộp của tháng trước mà phiếu tháng trước chưa
 * nộp thì tháng trước, còn lại tháng này. `cur` = dữ liệu của tháng hiện tại.
 */
export function pickDefaultMonth(now: Date, cur: MyStaffEvaluationDto): string {
  const month = vnMonthKey(now)
  const prev = addMonths(month, -1)
  const deadline = nextMonthDeadline(prev, dayOf(cur.selfDeadline))
  const item = cur.history.find((h) => h.month === prev)
  return now < deadline && item?.status === 'DRAFT' && !item.excluded ? prev : month
}

/** Ngày trong tháng theo giờ VN. */
const vnDay = (d: Date) => Number(new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(8, 10))

/** Hạn đánh giá của tổ thường rơi ngày 05: đến hết ngày 10 mặc định xem tháng trước nếu còn phiếu chưa duyệt. */
export function pickTeamMonth(
  now: Date,
  prevRows:
    | readonly {
        evaluationId: string | null
        status: string | null
        excludedReason: string | null
      }[]
    | undefined
): string {
  const month = vnMonthKey(now)
  const open = prevRows?.some((r) => r.evaluationId && !r.excludedReason && r.status !== 'APPROVED')
  return vnDay(now) <= 10 && open ? addMonths(month, -1) : month
}
