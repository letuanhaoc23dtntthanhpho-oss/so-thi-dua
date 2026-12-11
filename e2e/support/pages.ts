import type { Locator, Page } from '@playwright/test'
import { expect } from '@playwright/test'
import type { E2eActor, E2eLane, E2eManifest } from './manifest'

export type PageEntry = {
  role: string
  actor: (m: E2eManifest, l: E2eLane) => E2eActor | null
  routes: string[]
}

/** Các trang chính theo vai trò (dùng chung cho a11y và layout). */
export const PAGES: PageEntry[] = [
  {
    role: 'khách',
    actor: () => null,
    routes: ['/dang-nhap', '/dang-ky', '/quen-mat-khau', '/quyen-rieng-tu']
  },
  {
    role: 'học sinh',
    actor: (_m, l) => l.studentResults,
    routes: [
      '/ne-nep/tong-ket/xep-hang',
      '/ne-nep/tong-ket/chi-tiet',
      '/hoc-vu/thoi-khoa-bieu',
      '/hoc-vu/ra-vao-truong',
      '/hoc-vu/thong-bao',
      '/tai-khoan/thong-tin'
    ]
  },
  {
    role: 'Cờ đỏ',
    actor: (_m, l) => l.redFlag,
    routes: ['/ne-nep/cham-diem', '/ne-nep/cham-diem/lich-su', '/ne-nep/xem-lai']
  },
  {
    role: 'GV nề nếp',
    actor: (_m, l) => l.discipline,
    routes: [
      '/ne-nep/xem-lai',
      '/ne-nep/noi-dung',
      '/ne-nep/nhan-su/co-do',
      '/ne-nep/nhan-su/gv-ne-nep'
    ]
  },
  {
    role: 'GVCN',
    actor: (_m, l) => l.gvcn,
    routes: ['/ne-nep/tong-ket/chi-tiet', '/quan-ly/duyet', '/hoc-vu/ra-vao-truong']
  },
  {
    role: 'admin',
    actor: (m) => m.admin,
    routes: [
      '/ne-nep/noi-dung',
      '/ne-nep/nhan-su/co-do',
      '/ne-nep/tong-ket/xep-hang',
      '/quan-ly/tai-khoan',
      '/lop'
    ]
  },
  { role: 'bảo vệ', actor: (m) => m.guard, routes: ['/hoc-vu/ra-vao-truong'] }
]

export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.ant-skeleton, .ant-spin-spinning')).toHaveCount(0)
}

/** Khung Điều kiện tìm kiếm thu gọn sẵn trên điện thoại: mở ra nếu đang thu gọn. */
export async function expandSearch(page: Page): Promise<void> {
  const open = page.getByRole('button', { name: 'Mở rộng điều kiện tìm kiếm' })
  if (await open.isVisible()) await open.click()
}

/** Hàng bảng (≥ 768 px) hoặc thẻ (màn hẹp) khớp `name`. */
export function rowOrCard(page: Page, name: RegExp | string): Locator {
  const wide = (page.viewportSize()?.width ?? 0) >= 768
  return wide
    ? page.locator('tr.ant-table-row').filter({ hasText: name })
    : page.locator('.ant-card .ant-card').filter({ hasText: name })
}
