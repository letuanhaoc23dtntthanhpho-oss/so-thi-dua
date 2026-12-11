import { HttpError } from './http-error'

const EOCD_SIG = 0x06054b50
const CEN_SIG = 0x02014b50
const MAX_TOTAL_BYTES = 20 * 1024 * 1024
const MAX_ENTRIES = 2000
/** Tỉ lệ nén tối đa của một mục lớn (xlsx thật chỉ cỡ vài chục lần). */
const MAX_RATIO = 100
const RATIO_MIN_SIZE = 1024 * 1024

const bad = (msg = 'File Excel không hợp lệ hoặc quá lớn khi giải nén') =>
  new HttpError(400, 'invalid_file', msg)

/**
 * Đọc thư mục trung tâm của file zip (không giải nén) và từ chối "zip bomb":
 * tổng dung lượng sau giải nén > 20 MB, quá nhiều mục, hoặc một mục có tỉ lệ nén vô lý.
 * File không phải zip ⇒ cũng bị từ chối (xlsx luôn là zip).
 */
export function assertSafeZip(buf: Buffer): void {
  const min = Math.max(0, buf.length - 22 - 0xffff)
  let eocd = -1
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw bad('Hãy chọn một file Excel (.xlsx)')
  const total = buf.readUInt16LE(eocd + 10)
  const cdSize = buf.readUInt32LE(eocd + 12)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw bad()
  if (total > MAX_ENTRIES) throw bad()
  let pos = cdOffset
  let sum = 0
  for (let n = 0; n < total; n++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== CEN_SIG) throw bad()
    const comp = buf.readUInt32LE(pos + 20)
    const uncomp = buf.readUInt32LE(pos + 24)
    if (comp === 0xffffffff || uncomp === 0xffffffff) throw bad()
    sum += uncomp
    if (sum > MAX_TOTAL_BYTES) throw bad()
    if (uncomp > RATIO_MIN_SIZE && uncomp / Math.max(comp, 1) > MAX_RATIO) throw bad()
    pos += 46 + buf.readUInt16LE(pos + 28) + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32)
  }
}
