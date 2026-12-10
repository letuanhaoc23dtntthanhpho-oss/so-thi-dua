import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../support/fixtures'

const REASON = 'Lớp đã lau bảng và quét lớp trước giờ chấm'

/** Hàng bảng (≥ 768 px) hoặc thẻ (màn hẹp) khớp `name`. */
function rowOrCard(page: Page, name: RegExp): Locator {
  const wide = (page.viewportSize()?.width ?? 0) >= 768
  return wide
    ? page.locator('tr.ant-table-row').filter({ hasText: name })
    : page.locator('.ant-card .ant-card').filter({ hasText: name })
}

test('GVCN gửi đề nghị từ Tổng kết, GV nề nếp chấp nhận, điểm đổi và dòng hiện Đã sửa', async ({
  pageAs,
  lane
}) => {
  // GVCN (hoặc Lớp trưởng) gửi từ Tổng kết → Chi tiết điểm.
  const gvcn = await pageAs(lane.gvcn)
  await gvcn.goto('/ne-nep/tong-ket/chi-tiet')
  const evalRow = new RegExp('Thực hiện 15 phút đầu giờ')
  await expect(rowOrCard(gvcn, evalRow)).toContainText('8/10')
  await rowOrCard(gvcn, evalRow).getByRole('button', { name: 'Đề nghị xem lại' }).click()

  const modal = gvcn.getByRole('dialog')
  await modal.getByLabel('Lý do').fill(REASON)
  await modal.getByRole('button', { name: 'Gửi đề nghị' }).click()
  await expect(rowOrCard(gvcn, evalRow)).toContainText('Đang chờ xem lại')

  // Chỉ GV phụ trách nề nếp xử lý ở Xem lại.
  const teacher = await pageAs(lane.discipline)
  await teacher.goto('/ne-nep/xem-lai')
  const mine = new RegExp(lane.className)
  const target = rowOrCard(teacher, mine).filter({ hasText: REASON })
  await expect(target).toHaveCount(1)
  await target.getByRole('button', { name: 'Duyệt' }).click()
  const drawer = teacher.getByRole('dialog')
  await expect(drawer.getByText(REASON)).toBeVisible()
  await drawer.getByLabel('Điểm mới').fill('9.5')
  await drawer.getByRole('button', { name: 'Chấp nhận' }).click()
  await expect(teacher.getByRole('dialog')).toHaveCount(0)
  await expect(rowOrCard(teacher, mine).filter({ hasText: REASON })).toHaveCount(0)

  await gvcn.reload()
  const after = rowOrCard(gvcn, evalRow)
  await expect(after).toContainText('9,5/10')
  await expect(after).toContainText('Đã sửa qua xem lại')
  await expect(after).toContainText('Đã chấp nhận')
})
