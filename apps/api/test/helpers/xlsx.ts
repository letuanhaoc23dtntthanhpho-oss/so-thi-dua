import ExcelJS from 'exceljs'

/** Tạo xlsx trong bộ nhớ. Mỗi mảng gồm cả hàng tiêu đề; `null` = ô trống. */
export async function buildWorkbook(sheets: Record<string, (string | null)[][]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name)
    rows.forEach((cells, i) => {
      cells.forEach((v, j) => {
        if (v !== null) ws.getRow(i + 1).getCell(j + 1).value = v
      })
    })
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}
