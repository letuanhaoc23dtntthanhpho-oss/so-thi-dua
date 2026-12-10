import { EXPORT_MAX_ROWS } from '@sotd/shared'
import ExcelJS from 'exceljs'
import type { FastifyReply } from 'fastify'
import { addTableSheet, safeCell, type Cell } from './excel.js'
import { HttpError } from './http-error.js'

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function skipTake(q: { page: number; pageSize: number }): { skip: number; take: number } {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize }
}

export function assertExportSize(total: number): void {
  if (total > EXPORT_MAX_ROWS) {
    throw new HttpError(
      400,
      'export_too_large',
      'Quá 10.000 dòng — hãy thu hẹp điều kiện tìm kiếm rồi xuất lại.'
    )
  }
}

function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export'
  )
}

/** `<base>_YYYYMMDD_HHmm.xlsx` theo giờ Asia/Ho_Chi_Minh (UTC+7), ASCII. */
export function exportFileName(base: string, now: Date): string {
  const vn = new Date(now.getTime() + 7 * 3600_000).toISOString()
  const d = vn.slice(0, 10).replace(/-/g, '')
  const t = vn.slice(11, 16).replace(':', '')
  return `${slug(base)}_${d}_${t}.xlsx`
}

const safe = (v: Cell): Cell => (typeof v === 'string' ? safeCell(v) : v)

export type ExportColumn<R> = {
  header: string
  value: (row: R, index: number) => string | number | Date | null
  width?: number
}

export async function sendXlsx<R>(
  reply: FastifyReply,
  o: { base: string; title: string; columns: ExportColumn<R>[]; rows: R[]; now: Date }
): Promise<FastifyReply> {
  const wb = new ExcelJS.Workbook()
  const headers = ['STT', ...o.columns.map((c) => c.header)]
  const rows: Cell[][] = o.rows.map((r, i) => [i + 1, ...o.columns.map((c) => safe(c.value(r, i)))])
  const ws = addTableSheet(
    wb,
    o.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '),
    o.title,
    headers,
    rows
  )
  o.columns.forEach((c, i) => {
    if (c.width) ws.getColumn(i + 2).width = c.width
  })
  const buf = Buffer.from(await wb.xlsx.writeBuffer())
  return reply
    .header('content-type', XLSX_MIME)
    .header('content-disposition', `attachment; filename="${exportFileName(o.base, o.now)}"`)
    .header('cache-control', 'no-store')
    .send(buf)
}
