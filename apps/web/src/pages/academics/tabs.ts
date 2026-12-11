import type { Capabilities } from '@sotd/shared'

export type AcademicsTabKey = 'thoi-khoa-bieu' | 'ra-vao-truong' | 'thong-bao'

export interface AcademicsTabDef {
  key: AcademicsTabKey
  label: string
  /** Tab hiện khi trả `true`. */
  visible: (c: Capabilities) => boolean
}

/**
 * Đăng ký tab Học vụ (giống MANAGE_TABS). Thứ tự mảng = thứ tự hiển thị. Thêm/đổi tab: sửa
 * điều kiện capability ở đây và gắn component ở `ACADEMICS_TAB_PANELS` (panels.tsx).
 */
export const ACADEMICS_TABS: readonly AcademicsTabDef[] = [
  { key: 'thoi-khoa-bieu', label: 'Thời khóa biểu', visible: (c) => c.viewAcademics },
  { key: 'ra-vao-truong', label: 'Quản lý học sinh ra/vào trường', visible: (c) => c.viewLeave },
  { key: 'thong-bao', label: 'Thông báo', visible: (c) => c.viewAcademics }
]

export function academicsTabsFor(c: Capabilities): { key: AcademicsTabKey; label: string }[] {
  return ACADEMICS_TABS.filter((t) => t.visible(c)).map((t) => ({ key: t.key, label: t.label }))
}
