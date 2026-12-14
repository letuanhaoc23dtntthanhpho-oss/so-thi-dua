import { expect, test } from '../support/fixtures'
import { rowOrCard } from '../support/pages'

// PDF tối thiểu hợp lệ (có bảng xref) để pdf.js dựng được trang.
function minimalPdf(): Buffer {
  const objs = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>'
  ]
  let s = '%PDF-1.1\n'
  const offsets = objs.map((o, i) => {
    const at = s.length
    s += `${i + 1} 0 obj\n${o}\nendobj\n`
    return at
  })
  const xref = s.length
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  s += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  s += `trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(s, 'latin1')
}
const PDF = minimalPdf()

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
  // Nội dung tệp hiện sẵn bên dưới (không cần bấm Xem trước): mỗi trang là một canvas có nhãn truy cập.
  await expect(view.getByLabel(`Trang 1/1 của ${fileName}`)).toBeVisible()
  await expect(view.getByRole('link', { name: /Xem trước/ })).toHaveCount(0)
  expect(
    await student.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ).toBe(true)
  const [download] = await Promise.all([
    student.waitForEvent('download'),
    view.getByRole('link', { name: /Tải về/ }).click()
  ])
  expect(download.suggestedFilename()).toBe(fileName)
})

test('Học sinh xem được tệp Word ngay trong thông báo (bộ chuyển đổi giả)', async ({
  pageAs,
  manifest,
  lane
}) => {
  const title = `Thông báo có Word ${lane.code} ${Date.now()}`
  const fileName = `mau-${lane.code.toLowerCase()}.docx`

  const admin = await pageAs(manifest.admin)
  await admin.goto('/hoc-vu/thong-bao')
  await admin.getByRole('button', { name: 'Tạo thông báo' }).click()
  const dialog = admin.getByRole('dialog')
  await dialog.getByLabel('Tiêu đề').fill(title)
  await dialog.getByLabel('Nội dung').fill('Xem tệp Word đính kèm.')
  await dialog.locator('input[type=file]').setInputFiles({
    name: fileName,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    // Bộ chuyển đổi giả (E2E_FAKE_CONVERTER) không đọc nội dung tệp.
    buffer: Buffer.from('PK\u0003\u0004 e2e')
  })
  await expect(dialog.getByText(fileName)).toBeVisible()
  await dialog.getByRole('button', { name: 'Đăng', exact: true }).click()
  await expect(admin.getByText('Đã đăng thông báo')).toBeVisible()

  const student = await pageAs(lane.studentResults)
  await student.goto('/hoc-vu/thong-bao')
  const item = rowOrCard(student, title)
  await expect(item).toHaveCount(1)
  await item.getByRole('button', { name: 'Xem' }).click()
  const view = student.getByRole('dialog').filter({ hasText: title })
  await expect(view.getByText(`📎 ${fileName}`)).toBeVisible()
  // Có thể thấy "Đang chuẩn bị bản xem…" trước; danh sách tự làm tươi rồi hiện trang PDF.
  await expect(view.getByLabel(`Trang 1/1 của ${fileName}`)).toBeVisible({ timeout: 30_000 })
  await expect(view.getByText('Tệp Word/Excel/PowerPoint cần tải về để xem')).toHaveCount(0)
  expect(
    await student.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  ).toBe(true)
})
