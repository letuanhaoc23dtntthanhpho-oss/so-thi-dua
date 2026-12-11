// Lưu ý: không chạy spec này trong khoảng 23:55–24:00 giờ VN — giờ đi dự kiến mặc định
// (mốc 5 phút kế tiếp) rơi sang ngày mai nên sẽ không hiện ở nhóm "Được phép ra hôm nay" của cổng.
import type { Locator, Page } from '@playwright/test'
import { latestLeaveId, shiftLeaveBack, withDb } from '../support/db'
import { expect, test } from '../support/fixtures'

const OFFLINE_MESSAGE = 'Mất kết nối mạng — các thao tác chưa được lưu. Hãy thử lại khi có mạng.'

/** Nhóm trên màn cổng, nhận diện theo tiêu đề `Tên nhóm (n)`. */
function gateGroup(page: Page, title: string): Locator {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: new RegExp(`^${title} \\(`) })
  })
}

function gateCard(scope: Locator | Page, name: string): Locator {
  return scope.locator('.ant-card').filter({ hasText: name })
}

async function gateSearch(page: Page, text: string): Promise<void> {
  await page.getByRole('searchbox', { name: 'Tìm học sinh hoặc lớp' }).fill(text)
}

/** Dòng (bảng ≥ md) hoặc thẻ (mobile) của một học sinh trong danh sách đơn của GVCN. */
function leaveRow(page: Page, name: string): Locator {
  return page.locator('tr.ant-table-row, .ant-card .ant-card').filter({ hasText: name })
}

async function openGroup(page: Page, label: RegExp): Promise<void> {
  await page.locator('.ant-segmented-item').filter({ hasText: label }).click()
}

test('Đơn xin ra ngoài đến về muộn', async ({ pageAs, lane, manifest }) => {
  const reason = 'Về nhà lấy đồ'
  const name = lane.studentLeave.fullName

  // Học sinh gửi đơn với giờ mặc định.
  const student = await pageAs(lane.studentLeave)
  await student.goto('/hoc-vu/ra-vao-truong')
  await student.getByRole('button', { name: 'Xin ra ngoài' }).click()
  await student.getByLabel('Lý do').fill(reason)
  await student.getByRole('button', { name: 'Gửi đơn' }).click()
  await expect(student.getByText('Chờ duyệt').first()).toBeVisible()

  // GVCN duyệt.
  const gvcn = await pageAs(lane.gvcn)
  await gvcn.goto('/hoc-vu/ra-vao-truong')
  await expect(leaveRow(gvcn, name)).toBeVisible()
  await leaveRow(gvcn, name).getByRole('button', { name: 'Duyệt', exact: true }).click()
  await expect(leaveRow(gvcn, name)).toHaveCount(0)

  // Bảo vệ (luôn mobile 390×844): Được phép ra → Đã ra.
  const guard = await pageAs(manifest.guard, { mobile: true })
  await guard.goto('/hoc-vu/ra-vao-truong')
  await gateSearch(guard, name)
  const allowed = gateGroup(guard, 'Được phép ra hôm nay')
  await expect(gateCard(allowed, name)).toBeVisible()
  // D-43: Bảo vệ không thấy lý do.
  await expect(gateCard(allowed, name)).not.toContainText(reason)
  const outButton = gateCard(allowed, name).getByRole('button', { name: 'Đã ra', exact: true })
  const outBg = await outButton.evaluate((el) => getComputedStyle(el).backgroundColor)
  await outButton.click()
  await expect(guard.getByRole('button', { name: 'Hoàn tác' })).toBeVisible()
  await expect(gateCard(gateGroup(guard, 'Đang ở ngoài'), name)).toBeVisible()

  // Lùi 3 giờ ⇒ quá giờ chưa về.
  await shiftLeaveBack(await latestLeaveId(lane.studentLeave.id), 3 * 3_600_000)
  await guard.reload()
  await gateSearch(guard, name)
  const overdue = gateGroup(guard, 'Quá giờ chưa về')
  await expect(overdue).toBeVisible()
  await expect(guard.locator('section').first()).toContainText('Quá giờ chưa về')
  await expect(gateCard(overdue, name)).toBeVisible()

  // GVCN thấy "Quá giờ" ở tab Đang ở ngoài.
  await gvcn.reload()
  await openGroup(gvcn, /^Đang ở ngoài/)
  await expect(leaveRow(gvcn, name)).toContainText('Quá giờ')

  // Bảo vệ bấm Đã về.
  const backButton = gateCard(overdue, name).getByRole('button', { name: 'Đã về', exact: true })
  // Nút Đã về màu xanh lá, khác nút Đã ra.
  const backBg = await backButton.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(backBg).not.toBe(outBg)
  // Quy về RGB bằng canvas (trình duyệt có thể trả color-mix/oklch thay vì rgb()).
  const [r, g, b] = await backButton.evaluate((el) => {
    const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
    ctx.fillStyle = getComputedStyle(el).backgroundColor
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  })
  expect(g).toBeGreaterThan(r as number)
  expect(g).toBeGreaterThan(b as number)
  await backButton.click()
  await expect(gateCard(guard.locator('section'), name)).toHaveCount(0)

  // Học sinh thấy "Về muộn X phút".
  await student.reload()
  const tag = student.getByText(/Về muộn \d+ phút/)
  await expect(tag).toBeVisible()
  const minutes = Number(/(\d+) phút/.exec((await tag.first().textContent()) ?? '')?.[1])
  expect(minutes).toBeGreaterThanOrEqual(55)
  expect(minutes).toBeLessThanOrEqual(75)
})

test('Ra ngoài không có đơn rồi GVCN bấm Đã biết', async ({ pageAs, lane, manifest }) => {
  const name = lane.studentAdHoc.fullName
  const guard = await pageAs(manifest.guard, { mobile: true })
  await guard.goto('/hoc-vu/ra-vao-truong')
  await guard.getByRole('button', { name: 'Ra ngoài không có đơn' }).click()
  const drawer = guard.getByRole('dialog', { name: 'Ra ngoài không có đơn' })
  await drawer.getByRole('combobox', { name: 'Học sinh' }).fill(name)
  const option = guard.locator('.ant-select-item-option').filter({ hasText: name })
  await expect(option).toHaveCount(1)
  // Enter chỉ chọn khi gợi ý đã được đánh dấu; WebKit đôi khi đánh dấu chậm hơn lúc kết quả tìm vừa về.
  await expect(option).toHaveClass(/ant-select-item-option-active/)
  await drawer.getByRole('combobox', { name: 'Học sinh' }).press('Enter')
  await drawer.getByLabel('Lý do').fill('Đi khám răng')
  await drawer.getByRole('button', { name: 'Ghi nhận ra ngoài' }).click()
  await expect(drawer).toBeHidden()

  await gateSearch(guard, name)
  const outside = gateGroup(guard, 'Đang ở ngoài')
  await expect(gateCard(outside, name)).toContainText('Không có đơn')

  const gvcn = await pageAs(lane.gvcn)
  await gvcn.goto('/hoc-vu/ra-vao-truong')
  await openGroup(gvcn, /^Đang ở ngoài/)
  const row = leaveRow(gvcn, name)
  await expect(row).toContainText('Không có đơn')
  await expect(row).toContainText('Chờ GVCN xác nhận')
  await row.getByRole('button', { name: 'Đã biết', exact: true }).click()
  await expect(row).not.toContainText('Chờ GVCN xác nhận')
})

test('Mất mạng ở cổng: chỉ cảnh báo, bấm lại khi có mạng', async ({ pageAs, lane, manifest }) => {
  const name = lane.studentOffline.fullName
  const guard = await pageAs(manifest.guard, { mobile: true })
  await guard.goto('/hoc-vu/ra-vao-truong')
  await gateSearch(guard, name)
  const allowed = gateGroup(guard, 'Được phép ra hôm nay')
  await expect(gateCard(allowed, name)).toBeVisible()

  await guard.context().setOffline(true)
  await expect(guard.getByText(OFFLINE_MESSAGE)).toBeVisible()
  await expect(guard.getByText('Mất kết nối mạng', { exact: true })).toBeVisible()
  await gateCard(allowed, name).getByRole('button', { name: 'Đã ra', exact: true }).click()
  await expect(
    guard.getByText(/Không kết nối được máy chủ|Mất kết nối mạng, vui lòng bấm lại/)
  ).toBeVisible()
  await expect(gateCard(allowed, name)).toBeVisible()

  await guard.context().setOffline(false)
  await expect(guard.getByText(OFFLINE_MESSAGE)).toBeHidden()
  await gateCard(allowed, name).getByRole('button', { name: 'Đã ra', exact: true }).click()
  await expect(gateCard(gateGroup(guard, 'Đang ở ngoài'), name)).toBeVisible()

  const count = await withDb(async (c) => {
    const r = await c.query<{ n: string }>(
      'SELECT count(*) AS n FROM "LeaveRequest" WHERE "studentId" = $1 AND "outAt" IS NOT NULL',
      [lane.studentOffline.id]
    )
    return Number(r.rows[0]?.n)
  })
  expect(count).toBe(1)
})
