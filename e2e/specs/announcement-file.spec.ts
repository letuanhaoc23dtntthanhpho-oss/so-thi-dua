import { expect, test } from '../support/fixtures'
import { rowOrCard } from '../support/pages'

// PDF tối thiểu hợp lệ (đủ để qua kiểm tra đuôi/loại tệp).
const PDF = Buffer.from(
  '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'trailer<</Root 1 0 R/Size 4>>\n%%EOF\n'
)

test('Quản trị đăng thông báo kèm PDF, học sinh thấy 📎 và tải được', async ({
  pageAs,
  manifest,
  lane
}) => {
  const title = `Thông báo có tệp ${lane.code} ${Date.now()}`
  const fileName = `huong-dan-${lane.code.toLowerCase()}.pdf`

  const admin = await pageAs(manifest.admin)
  await admin.goto('/hoc-vu/thong-bao')
  await admin.getByRole('button', { name: 'Tạo thông báo' }).click()
  const dialog = admin.getByRole('dialog')
  await dialog.getByLabel('Tiêu đề').fill(title)
  await dialog.getByLabel('Nội dung').fill('Xem tệp đính kèm.')
  await dialog.locator('input[type=file]').setInputFiles({
    name: fileName,
    mimeType: 'application/pdf',
    buffer: PDF
  })
  await expect(dialog.getByText(fileName)).toBeVisible()
  await dialog.getByRole('button', { name: 'Đăng', exact: true }).click()
  await expect(admin.getByText('Đã đăng thông báo')).toBeVisible()

  const student = await pageAs(lane.studentResults)
  await student.goto('/hoc-vu/thong-bao')
  const item = rowOrCard(student, title)
  await expect(item).toHaveCount(1)
  await expect(item.getByLabel('1 tệp đính kèm').first()).toBeVisible()
  await item.getByRole('button', { name: 'Xem' }).click()
  const view = student.getByRole('dialog').filter({ hasText: title })
  await expect(view.getByText(`📎 ${fileName}`)).toBeVisible()
  const [download] = await Promise.all([
    student.waitForEvent('download'),
    view.getByRole('link', { name: /Tải về/ }).click()
  ])
  expect(download.suggestedFilename()).toBe(fileName)
})
