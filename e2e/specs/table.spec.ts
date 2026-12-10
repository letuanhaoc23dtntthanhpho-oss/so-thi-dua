import { expect, test } from '../support/fixtures'
import { expandSearch } from '../support/pages'

test('Bảng Tài khoản: lọc, đổi trang, Xuất Excel; khổ màn quyết định bảng hay thẻ', async ({
  pageAs,
  manifest
}, testInfo) => {
  const page = await pageAs(manifest.admin)
  await page.goto('/quan-ly/tai-khoan')
  await expect(page.getByText('Điều kiện tìm kiếm')).toBeVisible()
  await expect(page.getByText('Kết quả tìm kiếm')).toBeVisible()

  await expandSearch(page)
  // Lọc theo vai trò rồi bấm Tìm kiếm.
  await page.getByRole('combobox', { name: 'Vai trò' }).click()
  await page.locator('.ant-select-item-option').filter({ hasText: 'Học sinh' }).click()
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click()
  const totalText = page.getByText(/Tổng số dòng \d+/)
  await expect(totalText).toBeVisible()
  const total = Number(/(\d+)/.exec((await totalText.textContent()) ?? '')?.[1])
  expect(total).toBeGreaterThan(10)

  // Đổi trang.
  await page.locator('.ant-pagination-item-2').click()
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2')

  // Xuất Excel nhận file .xlsx.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: /Xuất Excel/ }).click()
  ])
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/)

  const width = testInfo.project.use.viewport?.width ?? 0
  if (width >= 768 && width < 992) {
    // Máy tính bảng: bảng cuộn ngang, chưa có vùng cuộn dọc riêng.
    await expect(page.locator('.ant-table').first()).toBeVisible()
  } else if (width >= 992) {
    // Màn rộng: bảng có vùng cuộn riêng, không dùng thẻ.
    const body = page.locator('.ant-table-body').first()
    await expect(body).toBeVisible()
    const style = await body.evaluate((el) => {
      const s = getComputedStyle(el)
      return { overflowY: s.overflowY, maxHeight: s.maxHeight }
    })
    expect(['auto', 'scroll']).toContain(style.overflowY)
    expect(style.maxHeight).not.toBe('none')
  } else {
    // Điện thoại: bảng chuyển thành thẻ.
    await expect(page.locator('.ant-table')).toHaveCount(0)
    await expect(page.locator('.ant-card .ant-card').first()).toBeVisible()
  }
})
