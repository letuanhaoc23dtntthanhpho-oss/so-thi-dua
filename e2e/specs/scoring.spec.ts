import { expect, test } from '../support/fixtures'
import { jpegSize, makeLargeJpeg } from '../support/jpeg'

test('Cờ đỏ chấm phiếu trừ điểm: ảnh nén, hoàn tác; đối tượng không vi phạm lưu nhanh; xem tiêu chí', async ({
  pageAs,
  lane
}) => {
  const page = await pageAs(lane.redFlag)
  await page.goto('/ne-nep/cham-diem')

  // 1) Nội vụ: chọn V1 (mỗi mức một lần) + ảnh.
  await page.getByText('Nội vụ', { exact: true }).click()
  await page.getByLabel('Tìm theo tên').fill(lane.roomName)
  await page.getByRole('listitem').filter({ hasText: lane.roomName }).first().click()

  const drawer = page.getByRole('dialog')
  await drawer.getByRole('button', { name: 'Xem tiêu chí' }).click()
  const sheet = page.getByRole('dialog').last()
  await expect(sheet.getByText('Vệ sinh sạch sẽ').first()).toBeVisible()
  // Bấm nút đóng thay cho Escape: Escape gửi trước khi focus vào bảng tiêu chí sẽ đóng nhầm phiếu.
  await page
    .getByRole('dialog', { name: 'Tiêu chí chấm điểm' })
    .getByRole('button', { name: 'Đóng', exact: true })
    .first()
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(1)

  await drawer.getByRole('checkbox', { name: /\(V1\)/ }).check()
  await expect(drawer.getByTestId('total-deduction')).toHaveText('0,25')
  const save = drawer.getByRole('button', { name: 'Lưu phiếu' })
  await expect(save).toBeDisabled() // có trừ mà chưa có ảnh

  const jpeg = await makeLargeJpeg(page, 4000, 3000)
  expect(jpegSize(jpeg).width).toBe(4000)
  await drawer
    .getByLabel('Chọn ảnh')
    .setInputFiles({ name: 'phong.jpg', mimeType: 'image/jpeg', buffer: jpeg })
  await expect(drawer.getByAltText('Ảnh 1')).toBeVisible()

  const requestPromise = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/v1/scoring/batches')
  )
  await save.click()
  const body = (await requestPromise).postDataJSON() as {
    images: string[]
    items: { levels: { quantity: number }[] }[]
  }
  expect(body.items[0]!.levels.some((l) => l.quantity === 1)).toBe(true)
  const sent = Buffer.from(body.images[0]!, 'base64')
  const { width, height } = jpegSize(sent)
  expect(Math.max(width, height)).toBeLessThanOrEqual(1568)
  expect(sent.length).toBeLessThan(1_000_000)

  await expect(page.getByText('Đã lưu 2 dòng.')).toBeVisible()
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(page.getByText('Đã hoàn tác 2 dòng')).toBeVisible()

  // 2) Vệ sinh khu vực: không vi phạm, lưu ngay không cần ảnh.
  await page.getByText('Vệ sinh khu vực', { exact: true }).click()
  await page.getByLabel('Tìm theo tên').fill(lane.areaName)
  await page.getByRole('listitem').filter({ hasText: lane.areaName }).first().click()
  const drawer2 = page.getByRole('dialog')
  await drawer2.getByRole('button', { name: 'Không vi phạm – Lưu' }).click()
  await expect(page.getByText('Đã lưu 1 dòng.')).toBeVisible()

  await page.goto('/ne-nep/cham-diem/lich-su')
  await expect(page.getByText('Vệ sinh khu vực').first()).toBeVisible()
})
