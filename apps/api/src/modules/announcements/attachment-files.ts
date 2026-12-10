import { announcementFileExt } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { mimeFromKey } from '../../lib/storage'

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((x, i) => b[i] === x)

const SIG = {
  pdf: [0x25, 0x50, 0x44, 0x46], // %PDF
  zip: [0x50, 0x4b, 0x03, 0x04], // PK\x03\x04 (OOXML)
  ole: [0xd0, 0xcf, 0x11, 0xe0], // OLE2 (doc/xls/ppt)
  jpeg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47]
}

const SIG_BY_EXT: Record<string, number[]> = {
  pdf: SIG.pdf,
  docx: SIG.zip,
  xlsx: SIG.zip,
  pptx: SIG.zip,
  doc: SIG.ole,
  xls: SIG.ole,
  ppt: SIG.ole,
  jpg: SIG.jpeg,
  jpeg: SIG.jpeg,
  png: SIG.png
}

const NOT_ALLOWED = () =>
  new HttpError(
    400,
    'file_type_not_allowed',
    'Chỉ nhận PDF, Word, Excel, PowerPoint, ảnh JPG/PNG (file phải đúng định dạng)'
  )

/** Tên file hiển thị: bỏ đường dẫn, ký tự điều khiển; sửa lỗi UTF-8 bị đọc thành latin1. */
export function cleanFileName(raw: string): string {
  let name = raw
  const codes = Array.from(name, (c) => c.charCodeAt(0))
  if (codes.some((c) => c >= 0x80) && codes.every((c) => c <= 0xff)) {
    const fixed = Buffer.from(name, 'latin1').toString('utf8')
    if (!fixed.includes(String.fromCharCode(0xfffd))) name = fixed
  }
  name =
    name
      .replace(/[\\/]+/g, '/')
      .split('/')
      .pop() ?? ''
  name = Array.from(name)
    .filter((c) => c.charCodeAt(0) > 0x1f && c !== '\x7f' && c !== '"')
    .join('')
    .trim()
  return name.slice(-200)
}

/** Kiểm đuôi + chữ ký file; trả đuôi chuẩn và MIME. */
export function inspectAttachment(
  fileName: string,
  data: Uint8Array
): { ext: string; mimeType: string } {
  const ext = announcementFileExt(fileName)
  const sig = ext ? SIG_BY_EXT[ext] : undefined
  if (!ext || !sig || data.length < 8 || !startsWith(data, sig)) throw NOT_ALLOWED()
  return { ext, mimeType: mimeFromKey(`x.${ext}`) }
}
