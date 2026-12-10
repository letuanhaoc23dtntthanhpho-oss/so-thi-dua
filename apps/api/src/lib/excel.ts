import type ExcelJS from 'exceljs'

export type Cell = string | number | Date | null

/** Chặn formula injection: chuỗi bắt đầu bằng = + - @ (hoặc tab/CR) thêm tiền tố `'`. */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
}

export function addTableSheet(
  wb: ExcelJS.Workbook,
  name: string,
  title: string,
  headers: readonly string[],
  rows: Cell[][]
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] })
  ws.getCell(1, 1).value = title
  ws.getCell(1, 1).font = { bold: true }
  ws.mergeCells(1, 1, 1, headers.length)
  headers.forEach((h, i) => {
    const c = ws.getCell(2, i + 1)
    c.value = h
    c.font = { bold: true }
  })
  rows.forEach((row, r) => {
    row.forEach((v, i) => {
      if (v === null) return // ô trống: không gán value
      // chuỗi luôn ghi kiểu chuỗi (không bao giờ là công thức)
      ws.getCell(r + 3, i + 1).value = v
    })
  })
  headers.forEach((h, i) => {
    let len = h.length
    for (const row of rows) {
      const v = row[i]
      if (v !== null && v !== undefined) len = Math.max(len, String(v).length)
    }
    ws.getColumn(i + 1).width = Math.min(50, Math.max(8, len + 2))
  })
  return ws
}
