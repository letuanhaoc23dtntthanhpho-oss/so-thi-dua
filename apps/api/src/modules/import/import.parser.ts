import ExcelJS from 'exceljs'
import { HttpError } from '../../lib/http-error'

export type LopRow = { row: number; name: string; email: string }
export type PhongRow = { row: number; name: string; kind: string; cls: string; scoring: string }
export type KhuVucRow = { row: number; name: string; cls: string }
export type ToRow = { row: number; name: string; email: string; leader: string }

/** Giá trị ô thô đã trim (chuỗi rỗng = ô trống). Chưa kiểm hợp lệ. */
export type ParsedImport = {
  Lop: LopRow[]
  Phong: PhongRow[]
  KhuVuc: KhuVucRow[]
  To: ToRow[]
}

const invalidFile = () => new HttpError(400, 'invalid_file', 'File không phải Excel (.xlsx) hợp lệ')

export const SHEET_HEADERS = {
  Lop: ['Tên lớp', 'Email GVCN'],
  Phong: ['Tên phòng', 'Loại', 'Lớp', 'Chấm'],
  KhuVuc: ['Tên khu vực', 'Lớp'],
  To: ['Tên tổ', 'Email giáo viên', 'Tổ trưởng']
} as const

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>
    if (Array.isArray(o.richText))
      return (o.richText as { text: string }[])
        .map((t) => t.text)
        .join('')
        .trim()
    if ('result' in o) return cellText(o.result as ExcelJS.CellValue)
    if (typeof o.text === 'string') return o.text.trim()
    if (typeof o.hyperlink === 'string') return o.hyperlink.replace(/^mailto:/i, '').trim()
  }
  return ''
}

function readRows(
  ws: ExcelJS.Worksheet | undefined,
  cols: number
): { row: number; cells: string[] }[] {
  if (!ws) return []
  const out: { row: number; cells: string[] }[] = []
  ws.eachRow({ includeEmpty: false }, (r, rowNumber) => {
    if (rowNumber < 2) return
    const cells: string[] = []
    for (let c = 1; c <= cols; c++) cells.push(cellText(r.getCell(c).value))
    if (cells.some((x) => x !== '')) out.push({ row: rowNumber, cells })
  })
  return out
}

/** Thuần, không DB. Ném `invalid_file` khi không đọc được hoặc không có sheet nào trong 4 sheet. */
export async function parseImportWorkbook(buf: Buffer): Promise<ParsedImport> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
  } catch {
    throw invalidFile()
  }
  const find = (name: string) =>
    wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase())
  const sheets = { Lop: find('Lop'), Phong: find('Phong'), KhuVuc: find('KhuVuc'), To: find('To') }
  if (!sheets.Lop && !sheets.Phong && !sheets.KhuVuc && !sheets.To) throw invalidFile()
  return {
    Lop: readRows(sheets.Lop, 2).map(({ row, cells: [name, email] }) => ({
      row,
      name: name!,
      email: email!
    })),
    Phong: readRows(sheets.Phong, 4).map(({ row, cells: [name, kind, cls, scoring] }) => ({
      row,
      name: name!,
      kind: kind!,
      cls: cls!,
      scoring: scoring!
    })),
    KhuVuc: readRows(sheets.KhuVuc, 2).map(({ row, cells: [name, cls] }) => ({
      row,
      name: name!,
      cls: cls!
    })),
    To: readRows(sheets.To, 3).map(({ row, cells: [name, email, leader] }) => ({
      row,
      name: name!,
      email: email!,
      leader: leader!
    }))
  }
}

export async function buildTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  for (const [name, headers] of Object.entries(SHEET_HEADERS)) {
    const ws = wb.addWorksheet(name)
    ws.addRow([...headers])
    ws.getRow(1).font = { bold: true }
    ws.columns = headers.map(() => ({ width: 24 }))
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}
