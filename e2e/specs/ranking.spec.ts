import { expect, test } from '../support/fixtures'
import { expandSearch, rowOrCard } from '../support/pages'

test('Tổng kết › Xếp hạng tuần: lớp có điểm trừ hiện tổng trừ trong nhóm của mình', async ({
  pageAs,
  manifest,
  lane
}) => {
  const page = await pageAs(manifest.admin)
  await page.goto('/ne-nep/tong-ket/xep-hang')
  await expect(page.getByText('Điều kiện tìm kiếm')).toBeVisible()
  await expandSearch(page)
  await page.getByRole('combobox', { name: 'Tuần' }).click()
  await page.locator('.ant-select-item-option').filter({ hasText: '(tuần này)' }).click()
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click()

  await expect(page.getByRole('region', { name: 'Khác' })).toBeVisible()
  const row = rowOrCard(page, lane.className).first()
  await expect(row).toBeVisible()
  // Số chạy tới giá trị (GSAP): chờ đến khi tổng trừ khác 0.
  await expect
    .poll(async () => {
      const text = (await row.innerText()).replace(/\s+/g, ' ')
      const nums = [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.')))
      return nums.at(-1) ?? 0
    })
    .toBeGreaterThan(0)
})
