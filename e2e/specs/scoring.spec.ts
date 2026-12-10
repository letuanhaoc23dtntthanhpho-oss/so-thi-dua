import { expect, test } from '../support/fixtures'
import { jpegSize, makeLargeJpeg } from '../support/jpeg'

test('Cờ đỏ chấm tay: ảnh lớn được nén trước khi gửi; hoàn tác xóa dòng vừa chấm', async ({
  pageAs,
  lane
}) => {
  const page = await pageAs(lane.redFlag)
  await page.goto('/ne-nep/cham-diem')
  await page.getByText('Lớp học', { exact: true }).click()
  await page.getByLabel('Tìm theo tên').fill(lane.className)
  await page.getByRole('listitem').filter({ hasText: lane.className }).first().click()

  const drawer = page.getByRole('dialog')
  const jpeg = await makeLargeJpeg(page, 4000, 3000)
  expect(jpegSize(jpeg).width).toBe(4000)
  await drawer
    .getByLabel('Chọn ảnh')
    .setInputFiles({ name: 'lop.jpg', mimeType: 'image/jpeg', buffer: jpeg })
  await expect(drawer.getByAltText('Ảnh 1')).toBeVisible()

  await drawer.getByRole('combobox', { name: 'Tiêu chí' }).click()
  await page.locator('.ant-select-dropdown').getByTitle('Nề nếp', { exact: true }).click()
  await drawer.getByRole('spinbutton', { name: 'Điểm' }).fill('4')

  const requestPromise = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/v1/scoring/batches')
  )
  await drawer.getByRole('button', { name: 'Lưu', exact: true }).click()
  const body = (await requestPromise).postDataJSON() as { images: string[] }
  const sent = Buffer.from(body.images[0]!, 'base64')
  const { width, height } = jpegSize(sent)
  expect(Math.max(width, height)).toBeLessThanOrEqual(1568)
  expect(sent.length).toBeLessThan(1_000_000)

  await expect(page.getByText('Đã lưu 1 dòng.')).toBeVisible()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(page.getByText('Đã hoàn tác 1 dòng')).toBeVisible()

  await page.goto('/ne-nep/cham-diem/lich-su')
  await expect(page.getByText('Vệ sinh lớp').first()).toBeVisible()
  await expect(
    page.locator('tr.ant-table-row, .ant-card .ant-card').filter({ hasText: 'Nề nếp' })
  ).toHaveCount(0)
})
