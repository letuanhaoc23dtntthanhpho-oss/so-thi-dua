import ExcelJS from 'exceljs'
import { expect, test } from '../support/fixtures'
import { rowOrCard } from '../support/pages'

test('GV nề nếp nhập Excel đối tượng của nội dung Nội vụ: tải mẫu, xem trước, nhập', async ({
  pageAs,
  lane
}, testInfo) => {
  const page = await pageAs(lane.discipline)
  await page.goto('/ne-nep/noi-dung')
  await rowOrCard(page, 'Nội vụ').getByRole('button', { name: 'Mở' }).click()
  await page.getByRole('button', { name: 'Nhập Excel' }).click()

  const [template] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Tải file mẫu' }).click()
  ])
  expect(template.suggestedFilename()).toMatch(/\.xlsx$/)

  const targetName = `E2E nhập ${lane.code} ${Date.now() % 1_000_000}`
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Đối tượng')
  ws.addRow(['Tên đối tượng', 'Lớp phụ trách', 'Chấm (x)'])
  ws.addRow([targetName, '', 'x'])
  const file = testInfo.outputPath('doi-tuong.xlsx')
  await wb.xlsx.writeFile(file)

  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByText(/1 dòng: thêm 1, cập nhật 0/)).toBeVisible()
  await page.getByRole('button', { name: 'Nhập', exact: true }).click()
  await expect(page.getByText(/Đã nhập: thêm 1/)).toBeVisible()
  await expect(page.getByText(targetName).first()).toBeVisible()
})
