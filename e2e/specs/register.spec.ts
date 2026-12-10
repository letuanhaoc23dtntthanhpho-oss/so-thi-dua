import { E2E_PASSWORD } from '../support/env'
import { expect, test } from '../support/fixtures'
import { guestPage } from '../support/guest'
import { extractCode, readLatestMail } from '../support/mail'

test('Đăng ký → mã email → chờ duyệt → GVCN duyệt → vào Kết quả', async ({
  browser,
  pageAs,
  lane
}, testInfo) => {
  const stamp = Date.now()
  const fullName = `HS Mới ${lane.code} ${stamp}`
  const email = `moi.${lane.code.toLowerCase()}.${stamp}@e2e.local`
  const { page, close } = await guestPage(browser, testInfo)
  const sinceMs = Date.now() - 1000

  await page.goto('/dang-ky')
  await page.getByLabel('Họ tên').fill(fullName)
  await page.getByLabel('Lớp', { exact: true }).click()
  await page.locator('.ant-select-dropdown').getByTitle(lane.className, { exact: true }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(E2E_PASSWORD)

  // Hồ sơ học sinh bắt buộc: bỏ trống thì báo lỗi, không sang bước xác nhận email.
  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page.getByText('Vui lòng nhập SĐT phụ huynh')).toBeVisible()
  await expect(page).toHaveURL(/\/dang-ky/)

  const nationalId = `023${String(stamp).slice(-9)}`
  await page.getByRole('radio', { name: 'Nam' }).check()
  await page.getByLabel('Ngày sinh').fill('10/05/2011')
  await page.keyboard.press('Enter')
  await page.getByLabel('Dân tộc').click()
  await page.locator('.ant-select-dropdown').getByTitle('Kinh', { exact: true }).click()
  await page.getByLabel('Số CCCD / mã định danh').fill(nationalId)
  await page.getByLabel('SĐT phụ huynh').fill('0987654321')

  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page.getByText('Vui lòng đồng ý với Chính sách quyền riêng tư')).toBeVisible()
  await expect(page).toHaveURL(/\/dang-ky/)

  await page.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý/ }).check()
  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page).toHaveURL(/\/xac-nhan-email/)

  const mail = await readLatestMail(email, 'Mã xác nhận', { sinceMs })
  const code = extractCode(mail.text)
  await page.getByRole('textbox').first().click()
  await page.keyboard.type(code)
  await expect(page).toHaveURL(/\/cho-duyet/)

  const gvcn = await pageAs(lane.gvcn)
  await gvcn.goto('/quan-ly/duyet')
  const item = gvcn.locator('tr.ant-table-row, .ant-card .ant-card').filter({ hasText: fullName })
  await expect(item).toHaveCount(1)
  await item.getByRole('button', { name: 'Duyệt' }).click()
  await expect(gvcn.getByText(fullName)).toHaveCount(0)

  await page.reload()
  await expect(page).toHaveURL(/\/ne-nep\/tong-ket/)

  // Hồ sơ đã lưu từ lúc đăng ký: học sinh thấy ở Thông tin cá nhân.
  await page.goto('/tai-khoan/thong-tin')
  await expect(page.getByText(nationalId)).toBeVisible()
  await expect(page.getByText('0987654321')).toBeVisible()
  await close()
})
