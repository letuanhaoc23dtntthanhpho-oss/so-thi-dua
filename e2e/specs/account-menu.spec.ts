import { E2E_PASSWORD } from '../support/env'
import { expect, test } from '../support/fixtures'

test('Menu tài khoản: 5 mục, xem/sửa thông tin, đổi mật khẩu, đăng xuất', async ({
  browser,
  lane
}, testInfo) => {
  // Đăng nhập phiên riêng: đăng xuất ở cuối không làm hỏng phiên dùng chung của các spec khác.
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
  await expect(page).toHaveURL(/\/ne-nep\//)
  const open = async () => {
    await page.getByRole('button', { name: 'Tài khoản', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible()
  }

  await open()
  for (const name of [
    'Xem thông tin cá nhân',
    'Thay đổi thông tin cá nhân',
    'Đổi mật khẩu',
    'Xóa tài khoản',
    'Đăng xuất'
  ]) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  }

  await page.getByRole('link', { name: 'Xem thông tin cá nhân' }).click()
  await expect(page).toHaveURL(/\/tai-khoan\/thong-tin/)

  await open()
  await page.getByRole('link', { name: 'Thay đổi thông tin cá nhân' }).click()
  await expect(page).toHaveURL(/\/tai-khoan\/chinh-sua/)
  await expect(page.getByLabel('Họ tên')).toBeVisible()

  await open()
  await page.getByRole('link', { name: 'Đổi mật khẩu' }).click()
  await expect(page).toHaveURL(/\/tai-khoan\/doi-mat-khau/)
  await expect(page.getByLabel('Mật khẩu hiện tại')).toBeVisible()

  await open()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/dang-nhap/)
  await context.close()
})
