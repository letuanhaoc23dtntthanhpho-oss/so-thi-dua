import { readFile } from 'node:fs/promises'
import ExcelJS from 'exceljs'
import { expect, test } from '../support/fixtures'
import { expandSearch } from '../support/pages'

test('Quản trị xuất báo cáo tuần ra Excel và nội dung đúng', async ({
  pageAs,
  manifest,
  lane
}, testInfo) => {
  const page = await pageAs(manifest.admin)
  await page.goto('/ne-nep/tong-ket/xep-hang')
  await expect(page.getByText('Điều kiện tìm kiếm')).toBeVisible()
  await expandSearch(page)
  await page.getByRole('combobox', { name: 'Tuần' }).click()
  await page.locator('.ant-select-item-option').filter({ hasText: '(tuần này)' }).click()
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click()
  await expect(page.getByText(lane.className, { exact: false }).first()).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: /Xuất Excel/ }).click()
  ])
  expect(download.suggestedFilename()).toMatch(/^bao-cao-thi-dua-\d{4}-\d{2}-\d{2}\.xlsx$/)
  const file = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(file)

  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load((await readFile(file)) as unknown as ArrayBuffer)
  expect(wb.worksheets.map((w) => w.name)).toEqual(['Tổng hợp', 'Chi tiết'])

  const ws = wb.getWorksheet('Tổng hợp')!
  const cellText = (v: ExcelJS.CellValue): string =>
    v === null || v === undefined ? '' : String(v)
  // Hàng 1 là tiêu đề báo cáo, hàng 2 là tiêu đề cột.
  const header = (ws.getRow(2).values as ExcelJS.CellValue[]).slice(1).map(cellText)
  expect(header).toEqual(['Hạng', 'Lớp', 'GVCN', 'Lớp học', 'Khu vực', 'Kí túc', 'Tổng'])
  let found = false
  ws.eachRow((row, n) => {
    if (n < 3 || cellText(row.getCell(2).value) !== lane.className) return
    found = true
    expect(cellText(row.getCell(3).value)).toBe(lane.gvcn.fullName)
    expect(Number(row.getCell(4).value)).toBeGreaterThanOrEqual(3)
  })
  expect(found).toBe(true)
})
