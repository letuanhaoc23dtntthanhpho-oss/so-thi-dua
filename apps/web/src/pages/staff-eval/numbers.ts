export type ParsedQty = { ok: true; value: number | null } | { ok: false; error: string }

const PLAIN = /^\d+(,\d*)?$/
const THOUSANDS = /^\d{1,3}(\.\d{3})+(,\d*)?$/

/**
 * Đọc số kiểu Việt: dấu phẩy là thập phân (tối đa 2 chữ số), dấu chấm là phân cách nghìn
 * ("1.234" là 1234). Rỗng là chưa nhập. Không dùng parseFloat để "1.5" không bị hiểu thành 1,5.
 */
export function parseQty(text: string): ParsedQty {
  const t = text.trim()
  if (t === '') return { ok: true, value: null }
  if (!PLAIN.test(t) && !THOUSANDS.test(t))
    return { ok: false, error: 'Nhập số, dùng dấu phẩy cho phần lẻ (ví dụ 1,5)' }
  const [int = '', frac = ''] = t.replaceAll('.', '').split(',')
  if (frac.length > 2) return { ok: false, error: 'Tối đa 2 chữ số sau dấu phẩy' }
  return { ok: true, value: Number(frac ? `${int}.${frac}` : int) }
}

/** Hiển thị trong ô nhập: dấu phẩy thập phân, không dấu nghìn. */
export function formatQty(n: number | null | undefined): string {
  return n === null || n === undefined ? '' : String(n).replace('.', ',')
}
