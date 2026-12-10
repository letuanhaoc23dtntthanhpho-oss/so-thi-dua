import ExcelJS from 'exceljs'
import { expect, test } from '../support/fixtures'

test('GV nề nếp nhập Excel phòng: tải mẫu, xem trước, nhập, dòng mới hiện trong bảng', async ({
  pageAs,
  lane
}, testInfo) => {
  const page = await pageAs(lane.discipline)
  await page.goto('/ne-nep/phong-khu-vuc')
  await page.getByRole('button', { name: 'Nhập Excel' }).click()

  const [template] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Tải file mẫu' }).click()
  ])
  expect(template.suggestedFilename()).toMatch(/\.xlsx$/)

  const roomName = `E2E nhập ${lane.code} ${Date.now() % 1_000_000}`
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Phòng')
  ws.addRow(['Tên phòng', 'Loại', 'Lớp phụ trách', 'Chấm điểm (x)'])
  ws.addRow([roomName, 'Chức năng', '', 'x'])
  const file = testInfo.outputPath('phong.xlsx')
  await wb.xlsx.writeFile(file)

  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByText(/1 dòng: thêm 1, cập nhật 0/)).toBeVisible()
  await page.getByRole('button', { name: 'Nhập', exact: true }).click()
  await expect(page.getByText(/Đã nhập: thêm 1/)).toBeVisible()
  await expect(page.getByText(roomName).first()).toBeVisible()
})
