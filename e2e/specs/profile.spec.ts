import { expect, test } from '../support/fixtures'
import { expandSearch } from '../support/pages'

// Mỗi làn có lớp riêng, nên các spec dưới đây không đụng nhau giữa các project.

test('GVCN mở hồ sơ một học sinh lớp mình và sửa SĐT phụ huynh', async ({ pageAs, lane }) => {
  const page = await pageAs(lane.gvcn)
  await page.goto('/lop')
  // Mở ngăn Học sinh của lớp.
  const row = page.locator('tr.ant-table-row, .ant-card .ant-card').filter({
    hasText: lane.className
  })
  await row
    .getByRole('button', { name: /Học sinh/ })
    .first()
    .click()
  const drawer = page.getByRole('dialog', { name: `Học sinh lớp ${lane.className}` })
  await drawer.getByRole('button', { name: new RegExp(lane.studentResults.fullName) }).click()

  const dialog = page.getByRole('dialog').filter({ hasText: 'Hồ sơ học sinh' })
  await expect(dialog.getByText('0900000000')).toBeVisible()
  await dialog.getByRole('button', { name: 'Sửa', exact: true }).click()
  await dialog.getByLabel('SĐT phụ huynh').fill('0912345678')
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByText('Đã lưu hồ sơ')).toBeVisible()
  await expect(dialog.getByText('0912345678')).toBeVisible()
})

test('Admin hạ vai trò GVCN thấy cảnh báo nêu lớp', async ({ pageAs, lane, manifest }) => {
  const page = await pageAs(manifest.admin)
  await page.goto('/quan-ly/tai-khoan')
  await expect(page.getByText('Điều kiện tìm kiếm')).toBeVisible()
  await expandSearch(page)
  await page.getByLabel('Họ tên / email').fill(lane.gvcn.email)
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click()
  const row = page.locator('tr.ant-table-row, .ant-card .ant-card').filter({
    hasText: lane.gvcn.fullName
  })
  await expect(row).toHaveCount(1)
  await row.getByRole('button', { name: 'Sửa' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Vai trò mới').click()
  await page.locator('.ant-select-dropdown').getByTitle('Giáo viên', { exact: true }).click()
  await expect(dialog.getByText(new RegExp(`đang chủ nhiệm lớp ${lane.className}`))).toBeVisible()
  await dialog.getByRole('button', { name: 'Hủy' }).click()
})
