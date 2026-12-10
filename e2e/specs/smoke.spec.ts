import { E2E_PASSWORD } from '../support/env'
import { expect, test } from '../support/fixtures'

test('Đăng nhập bằng form rồi đăng xuất', async ({ browser, lane }, testInfo) => {
  const u = testInfo.project.use
  const context = await browser.newContext({
    ...(u.viewport ? { viewport: u.viewport } : {}),
    ...(u.isMobile !== undefined ? { isMobile: u.isMobile } : {}),
    ...(u.hasTouch !== undefined ? { hasTouch: u.hasTouch } : {}),
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    baseURL: u.baseURL as string
  })
  const page = await context.newPage()
  await page.goto('/dang-nhap')
  await page.getByLabel('Email').fill(lane.redFlag.email)
  await page.getByLabel('Mật khẩu').fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/ne-nep\/cham-diem/)
  await page.getByRole('button', { name: 'Tài khoản', exact: true }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/dang-nhap/)
  await context.close()
})

test('Quản trị viên và học sinh (đã đăng nhập sẵn) tải được trang đầu', async ({
  pageAs,
  manifest,
  lane
}) => {
  const admin = await pageAs(manifest.admin)
  await admin.goto('/')
  await expect(admin).toHaveURL(/\/ne-nep\/tong-ket\/xep-hang/)
  await expect(admin.locator('main, [role=main]').first()).toBeVisible()

  const student = await pageAs(lane.studentResults)
  await student.goto('/')
  await expect(student).toHaveURL(/\/ne-nep\/tong-ket\/xep-hang/)
})

test('Khung theo khổ màn', async ({ pageAs, manifest }, testInfo) => {
  const page = await pageAs(manifest.admin)
  await page.goto('/ne-nep/tong-ket/xep-hang')
  const vh = testInfo.project.use.viewport!.height
  if (/mobile/.test(testInfo.project.name)) {
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
    await expect(nav).toBeVisible()
    expect((await nav.boundingBox())!.y).toBeGreaterThan(vh / 2) // thanh đáy
  } else {
    const menu = page.getByRole('menu').first() // menu bên (antd Menu)
    await expect(menu).toBeVisible()
    expect((await menu.boundingBox())!.y).toBeLessThan(vh / 2)
    await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toHaveCount(0)
    await expect(page.locator('.ant-breadcrumb')).toContainText('Quản lý nề nếp')
    await expect(page.locator('.ant-breadcrumb')).toContainText('Tổng kết điểm nề nếp')
    if (testInfo.project.name === 'desktop') {
      await expect(menu.getByText('Quản lý nề nếp').first()).toBeVisible()
    }
  }
})
