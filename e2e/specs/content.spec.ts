import { expect, test } from '../support/fixtures'
import { rowOrCard } from '../support/pages'

test('GV nề nếp tạo nội dung Lao động với 1 đối tượng và 1 tiêu chí có 2 mức, xem bảng tiêu chí', async ({
  pageAs,
  lane
}) => {
  const page = await pageAs(lane.discipline)
  const name = `Lao động ${lane.code}`
  await page.goto('/ne-nep/noi-dung')

  await page.getByRole('button', { name: 'Thêm mới' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên nội dung').fill(name)
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(rowOrCard(page, name)).toHaveCount(1)
  await rowOrCard(page, name).getByRole('button', { name: 'Mở' }).click()
  await expect(page).toHaveURL(/\/ne-nep\/noi-dung\/.+/)

  // Đối tượng
  await page.getByRole('button', { name: 'Thêm mới' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên đối tượng').fill(`Vườn rau ${lane.code}`)
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(rowOrCard(page, `Vườn rau ${lane.code}`)).toHaveCount(1)

  // Tiêu chí có 2 mức trừ
  await page.getByRole('tab', { name: 'Tiêu chí' }).click()
  await page.getByRole('button', { name: 'Thêm mới' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên tiêu chí').fill('Chăm sóc vườn rau, bồn hoa')
  await dialog.getByLabel('Điểm tối đa').fill('10')
  await dialog.getByRole('button', { name: 'Thêm mức trừ' }).click()
  await dialog.getByLabel('Nội dung vi phạm 1').fill('Không nhổ cỏ bồn hoa')
  await dialog.getByLabel('Điểm trừ 1').fill('2')
  await dialog.getByLabel('Đơn vị 1').fill('tuần')
  await dialog.getByRole('button', { name: 'Thêm mức trừ' }).click()
  await dialog.getByLabel('Nội dung vi phạm 2').fill('Vườn rau nhiều cỏ')
  await dialog.getByLabel('Điểm trừ 2').fill('3')
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(rowOrCard(page, 'Chăm sóc vườn rau, bồn hoa')).toHaveCount(1)

  // Xem tiêu chí
  await page.getByRole('button', { name: 'Xem tiêu chí' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByText('Chăm sóc vườn rau, bồn hoa').first()).toBeVisible()
  await expect(sheet.getByText('2 điểm/tuần').first()).toBeVisible()
  await expect(sheet.getByText('Vườn rau nhiều cỏ').first()).toBeVisible()
})
