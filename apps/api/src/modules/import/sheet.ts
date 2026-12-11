import ExcelJS from 'exceljs'
import { IMPORT_KIND_LABEL, IMPORT_MAX_ROWS, type ImportKind } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { assertSafeZip } from '../../lib/zip-guard'
import { IMPORT_KIND_DEFS } from './kinds'

export type SheetRow = { row: number; cells: string[] }

const invalidFile = () => new HttpError(400, 'invalid_file', 'File không phải Excel (.xlsx) hợp lệ')

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.normalize('NFC').trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>
    if (Array.isArray(o.richText))
      return (o.richText as { text: string }[])
        .map((t) => t.text)
        .join('')
        .normalize('NFC')
        .trim()
    if ('result' in o) return cellText(o.result as ExcelJS.CellValue)
    if (typeof o.text === 'string') return o.text.normalize('NFC').trim()
    if (typeof o.hyperlink === 'string')
      return o.hyperlink
        .replace(/^mailto:/i, '')
        .normalize('NFC')
        .trim()
  }
  return ''
}

/** Tiêu đề so khớp: bỏ phần trong ngoặc ("(x)"), gộp khoảng trắng, không phân biệt hoa thường. */
const headerKey = (s: string): string =>
  s
    .normalize('NFC')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/**
 * Đọc **sheet đầu tiên**: dòng 1 là tiêu đề (phải khớp mẫu của `kind`), các dòng sau là dữ liệu.
 * Dòng trống bị bỏ nhưng số dòng giữ đúng theo file. Ném `invalid_file`, `invalid_template`, `import_too_large`.
 */
export async function readSheet(buf: Buffer, kind: ImportKind): Promise<SheetRow[]> {
  assertSafeZip(buf) // chặn zip bomb trước khi exceljs giải nén
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
  } catch {
    throw invalidFile()
  }
  const ws = wb.worksheets[0]
  if (!ws) throw invalidFile()
  const cols = IMPORT_KIND_DEFS[kind].columns
  const wrongTemplate = () =>
    new HttpError(
      400,
      'invalid_template',
      `File không đúng mẫu màn ${IMPORT_KIND_LABEL[kind]}. Hãy tải file mẫu của màn này và điền lại.`
    )
  const head = ws.getRow(1)
  cols.forEach((c, i) => {
    if (headerKey(cellText(head.getCell(i + 1).value)) !== headerKey(c.header))
      throw wrongTemplate()
  })
  const out: SheetRow[] = []
  ws.eachRow({ includeEmpty: false }, (r, rowNumber) => {
    if (rowNumber < 2) return
    const cells = cols.map((_, i) => cellText(r.getCell(i + 1).value))
    if (cells.some((x) => x !== '')) out.push({ row: rowNumber, cells })
  })
  if (out.length > IMPORT_MAX_ROWS) {
    throw new HttpError(
      400,
      'import_too_large',
      `File có ${out.length} dòng, tối đa ${IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần nhập`
    )
  }
  return out
}

/** File mẫu: sheet đầu chỉ có dòng tiêu đề in đậm; sheet "HuongDan" mô tả từng cột. */
export async function buildTemplate(kind: ImportKind): Promise<Buffer> {
  const def = IMPORT_KIND_DEFS[kind]
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(IMPORT_KIND_LABEL[kind])
  ws.addRow(def.columns.map((c) => c.header))
  ws.getRow(1).font = { bold: true }
  ws.columns = def.columns.map(() => ({ width: 26 }))
  const guide = wb.addWorksheet('HuongDan')
  guide.addRow(['Cột', 'Bắt buộc', 'Mô tả'])
  guide.getRow(1).font = { bold: true }
  for (const c of def.columns) guide.addRow([c.header, c.required ? 'Có' : 'Không', c.note])
  guide.addRow([])
  guide.addRow([
    'Lưu ý',
    '',
    'Chỉ sheet đầu tiên được đọc, dòng 1 là tiêu đề (không đổi tên, không đổi thứ tự cột). Tối đa 2.000 dòng.'
  ])
  guide.columns = [{ width: 24 }, { width: 12 }, { width: 80 }]
  return Buffer.from(await wb.xlsx.writeBuffer())
}
