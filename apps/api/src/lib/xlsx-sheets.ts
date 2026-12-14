import { inflateRawSync } from 'node:zlib'

const EOCD_SIG = 0x06054b50
const CEN_SIG = 0x02014b50
const LOC_SIG = 0x04034b50
const MAX_ENTRIES = 2000
const MAX_WORKBOOK_BYTES = 1024 * 1024
const TARGET = 'xl/workbook.xml'

/** Đọc `xl/workbook.xml` từ zip; null nếu có bất kỳ điều gì đáng ngờ. */
function readWorkbookXml(data: Uint8Array): string | null {
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  const min = Math.max(0, buf.length - 22 - 0xffff)
  let eocd = -1
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i
      break
    }
  }
  if (eocd < 0) return null
  const total = buf.readUInt16LE(eocd + 10)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  if (total === 0xffff || cdOffset === 0xffffffff || total > MAX_ENTRIES) return null
  let pos = cdOffset
  let found: { method: number; comp: number; uncomp: number; local: number } | null = null
  for (let n = 0; n < total; n++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== CEN_SIG) return null
    const flags = buf.readUInt16LE(pos + 8)
    const method = buf.readUInt16LE(pos + 10)
    const comp = buf.readUInt32LE(pos + 20)
    const uncomp = buf.readUInt32LE(pos + 24)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const local = buf.readUInt32LE(pos + 42)
    if (pos + 46 + nameLen > buf.length) return null
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen)
    if (name.replaceAll('\\', '/').toLowerCase() === TARGET) {
      // Trùng mục, tên lệch hoa/thường hoặc dấu gạch ngược: nghi ngờ.
      if (found || name !== TARGET) return null
      if (flags & 1 || comp === 0xffffffff || uncomp === 0xffffffff || local === 0xffffffff) {
        return null
      }
      found = { method, comp, uncomp, local }
    }
    pos += 46 + nameLen + extraLen + commentLen
  }
  if (!found || found.uncomp > MAX_WORKBOOK_BYTES) return null
  const l = found.local
  if (l + 30 > buf.length || buf.readUInt32LE(l) !== LOC_SIG) return null
  const start = l + 30 + buf.readUInt16LE(l + 26) + buf.readUInt16LE(l + 28)
  if (start + found.comp > buf.length) return null
  const raw = buf.subarray(start, start + found.comp)
  let out: Buffer
  if (found.method === 0) out = Buffer.from(raw)
  else if (found.method === 8) {
    out = inflateRawSync(raw, { maxOutputLength: MAX_WORKBOOK_BYTES })
  } else return null
  if (out.length > MAX_WORKBOOK_BYTES) return null
  return out.toString('utf8')
}

/**
 * true khi xlsx có ít nhất một sheet, MỌI sheet đều hiện (visible) và không đặt vùng in. Mọi nghi ngờ ⇒ false
 * (an toàn: thà false nhầm còn hơn làm lộ sheet ẩn). Không bao giờ ném lỗi.
 */
export function canShowWholeSheets(data: Uint8Array): boolean {
  try {
    const xml = readWorkbookXml(data)
    if (xml === null) return false
    if (xml.includes('<!--') || xml.includes('<![CDATA[') || xml.includes('<!ENTITY')) return false
    // Người soạn đã đặt vùng in: tôn trọng bố cục in (chế độ nguyên bảng hiện cả phần ngoài vùng in).
    if (/_xlnm\.Print_Area/i.test(xml)) return false
    // Thời gian tuyến tính: không cho `<` trong thẻ và chỉ bắt đầu thuộc tính ở đầu từ, để tệp dựng
    // có chủ đích không làm đứng tiến trình API (hàm này chạy đồng bộ).
    const tagRe = /<(?:[\w.-]+:)?sheet(?![\w.:-])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g
    const attrRe = /(?<![\w.:-])([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let sheets = 0
    for (const m of xml.matchAll(tagRe)) {
      sheets += 1
      const body = m[1] ?? ''
      const rest = body.replace(attrRe, '').replace(/\s+/g, '')
      if (rest !== '' && rest !== '/') return false
      for (const a of body.matchAll(attrRe)) {
        const local = a[1]!.slice(a[1]!.lastIndexOf(':') + 1)
        if (local === 'state' && (a[2] ?? a[3]) !== 'visible') return false
      }
    }
    // Số thẻ "sheet" phải khớp số lần chuỗi xuất hiện (phát hiện thẻ lạ).
    const loose = xml.match(/<(?:[\w.-]+:)?sheet[\s/>]/g)?.length ?? 0
    return sheets > 0 && sheets === loose
  } catch {
    return false
  }
}
