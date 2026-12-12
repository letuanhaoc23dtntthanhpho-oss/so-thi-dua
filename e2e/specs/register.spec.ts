import { E2E_PASSWORD } from '../support/env'
import { expect, test } from '../support/fixtures'
import { guestPage } from '../support/guest'
import { extractCode, readLatestMail } from '../support/mail'

test('Đăng ký → xác minh email trong form → chờ duyệt → GVCN duyệt → vào Kết quả', async ({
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
  await page.getByLabel('Họ và tên').fill(fullName)
  await page.getByLabel('Lớp', { exact: true }).click()
  await page.locator('.ant-select-dropdown').getByTitle(lane.className, { exact: true }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Gửi mã xác minh' }).click()
  const mail = await readLatestMail(email, 'Mã xác minh', { sinceMs })
  await page.getByLabel('Mã xác minh').fill(extractCode(mail.text))
  await page.getByRole('button', { name: 'Xác minh', exact: true }).click()
  await expect(page.getByText('✓ Đã xác minh')).toBeVisible()
  await page.getByLabel('Mật khẩu', { exact: true }).fill(E2E_PASSWORD)
  await page.getByLabel('Xác nhận lại mật khẩu').fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Tiếp theo' }).click()

  // Hồ sơ học sinh bắt buộc: bỏ trống thì báo lỗi, không tạo tài khoản.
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

test('Tiếp tục với Google (giả) → email đã xác minh, không có mật khẩu → Đăng ký → chờ duyệt', async ({
  browser,
  lane
}, testInfo) => {
  const stamp = Date.now()
  const email = `gg.${lane.code.toLowerCase()}.${stamp}@e2e.local`
  const { page, close } = await guestPage(browser, testInfo)

  // Máy chủ e2e dùng Google giả: gắn danh tính (mã `e2e:<email>`) vào địa chỉ chuyển hướng về callback.
  await page.route('**/api/v1/auth/google/start*', async (route) => {
    const res = await route.fetch({ maxRedirects: 0 })
    const target = new URL(res.headers()['location']!, res.url())
    target.searchParams.set('code', `e2e:${email}`)
    await route.fulfill({
      response: res,
      headers: { ...res.headers(), location: target.toString() }
    })
  })

  await page.goto('/dang-nhap')
  await page.getByRole('link', { name: /Tiếp tục với Google/ }).click()
  await expect(page).toHaveURL(/\/dang-ky/)
  await expect(page.getByText('✓ Đã xác minh')).toBeVisible()
  await expect(page.getByLabel('Email')).toHaveValue(email)
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveCount(0)
  await page.getByLabel('Họ và tên').fill(`HS Google ${lane.code} ${stamp}`)
  await page.getByLabel('Lớp', { exact: true }).click()
  await page.locator('.ant-select-dropdown').getByTitle(lane.className, { exact: true }).click()
  await page.getByRole('button', { name: 'Tiếp theo' }).click()
  await page.getByRole('radio', { name: 'Nam' }).check()
  await page.getByLabel('Ngày sinh').fill('10/05/2011')
  await page.keyboard.press('Enter')
  await page.getByLabel('Dân tộc').click()
  await page.locator('.ant-select-dropdown').getByTitle('Kinh', { exact: true }).click()
  await page.getByLabel('Số CCCD / mã định danh').fill(`024${String(stamp).slice(-9)}`)
  await page.getByLabel('SĐT phụ huynh').fill('0987654322')
  await page.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý/ }).check()
  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page).toHaveURL(/\/cho-duyet/)
  await close()
})
