import { expect, test } from '../support/fixtures'

test('Thời khóa biểu: ô Buổi "Sáng" là một ô gộp 5 tiết', async ({ pageAs, lane }) => {
  const page = await pageAs(lane.studentResults)
  test.skip((page.viewportSize()?.width ?? 1024) < 768, 'Điện thoại hiện danh sách theo ngày')
  await page.goto('/hoc-vu/thoi-khoa-bieu')
  const table = page.getByRole('table', { name: 'Lịch lớp' })
  await expect(table).toBeVisible()
  await expect(table.getByRole('cell', { name: 'Sáng', exact: true })).toHaveCount(1)
  await expect(table.getByRole('cell', { name: 'Sáng', exact: true })).toHaveAttribute(
    'rowspan',
    '5'
  )
})

test('Link cũ /hoc-vu/lich chuyển sang Thời khóa biểu', async ({ pageAs, lane }) => {
  const page = await pageAs(lane.studentResults)
  await page.goto('/hoc-vu/lich')
  await expect(page).toHaveURL(/\/hoc-vu\/thoi-khoa-bieu/)
})
