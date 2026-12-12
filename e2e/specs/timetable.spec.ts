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

test('Admin sửa toàn trường tuần sau, học sinh chuyển "Tuần sau" thấy môn mới', async ({
  pageAs,
  manifest,
  lane
}) => {
  const subject = `Kiểm thử ${lane.code}`
  const admin = await pageAs(manifest.admin)
  test.skip(
    (admin.viewportSize()?.width ?? 1024) < 768,
    'Sửa lịch chỉ có trên máy tính/máy tính bảng'
  )
  await admin.goto('/hoc-vu/thoi-khoa-bieu')
  await admin.getByText(/^Tuần sau \(/).click()
  await admin.getByText('Sửa toàn trường').click()
  await expect(admin.getByRole('grid', { name: 'Lưới sửa toàn trường' })).toBeVisible()
  await expect(
    admin.getByRole('columnheader', { name: lane.className, exact: true })
  ).toHaveAttribute('colspan', '2')
  const cell = admin.getByRole('gridcell', {
    name: `${lane.className} Thứ 2 Chiều tiết 5`,
    exact: true
  })
  await cell.scrollIntoViewIfNeeded()
  await cell.click()
  await admin.keyboard.type(subject)
  await admin.keyboard.press('Enter')
  await expect(admin.getByText('1 ô đã thay đổi')).toBeVisible()
  await admin.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(admin.getByText(/^Đã lưu lịch \d+ lớp$/)).toBeVisible()

  const student = await pageAs(lane.studentResults)
  test.skip((student.viewportSize()?.width ?? 1024) < 768, 'Điện thoại hiện danh sách theo ngày')
  await student.goto('/hoc-vu/thoi-khoa-bieu')
  await student.getByText(/^Tuần sau \(/).click()
  await expect(student.getByRole('table', { name: 'Lịch lớp' }).getByText(subject)).toBeVisible()
  await student.getByText(/^Tuần này \(/).click()
  await expect(student.getByRole('table', { name: 'Lịch lớp' })).toBeVisible()
  await expect(student.getByText(subject)).toHaveCount(0)
})

test('Link cũ /hoc-vu/lich chuyển sang Thời khóa biểu', async ({ pageAs, lane }) => {
  const page = await pageAs(lane.studentResults)
  await page.goto('/hoc-vu/lich')
  await expect(page).toHaveURL(/\/hoc-vu\/thoi-khoa-bieu/)
})
