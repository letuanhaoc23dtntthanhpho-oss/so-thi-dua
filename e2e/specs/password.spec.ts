import { E2E_PASSWORD } from '../support/env'
import { expect, test } from '../support/fixtures'
import { guestPage } from '../support/guest'
import { extractCode, readLatestMail } from '../support/mail'

test('Quên mật khẩu: mã từ hộp thư → mật khẩu mới thay mật khẩu cũ', async ({
  browser,
  lane
}, testInfo) => {
  const email = lane.studentReset.email
  const newPassword = `moi-${lane.code}-12345`
  const { page, close } = await guestPage(browser, testInfo)
  const sinceMs = Date.now() - 1000

  await page.goto('/dang-nhap')
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click()
  await expect(page).toHaveURL(/\/quen-mat-khau/)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Gửi mã' }).click()
  await expect(page.getByText(/mã đặt lại mật khẩu đã được gửi/)).toBeVisible()

  const mail = await readLatestMail(email, 'Mã đặt lại mật khẩu', { sinceMs })
  await page.getByRole('textbox').first().click()
  await page.keyboard.type(extractCode(mail.text))
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(newPassword)
  await page.getByLabel('Nhập lại mật khẩu mới').fill(newPassword)
  await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
  await expect(page).toHaveURL(/\/dang-nhap/)

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByText('Email hoặc mật khẩu không đúng')).toBeVisible()

  await page.getByLabel('Mật khẩu').fill(newPassword)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/ne-nep\/tong-ket/)
  await close()
})
