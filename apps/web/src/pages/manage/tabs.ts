import type { Capabilities } from '@sotd/shared'

export type ManageTabKey = 'duyet' | 'danh-sach' | 'tai-khoan' | 'doi-lop' | 'to-cua-toi'

export interface ManageTabDef {
  key: ManageTabKey
  label: (c: Capabilities) => string
  /** Tab hiện khi trả `true`. */
  visible: (c: Capabilities) => boolean
}

/**
 * Đăng ký tab Quản lý. Thứ tự mảng = thứ tự hiển thị. Thêm tab mới: thêm một mục ở đây
 * (khóa + điều kiện capability) và gắn component ở `MANAGE_TAB_PANELS` (panels.tsx).
 */
export const MANAGE_TABS: readonly ManageTabDef[] = [
  {
    key: 'duyet',
    label: (c) => (c.isAdmin ? 'Duyệt' : 'Chờ duyệt'),
    visible: (c) => c.approveUsers
  },
  { key: 'danh-sach', label: () => 'Danh sách', visible: (c) => c.manageOrg },
  { key: 'tai-khoan', label: () => 'Tài khoản', visible: (c) => c.manageOrg },
  { key: 'doi-lop', label: () => 'Đổi lớp', visible: (c) => c.decideClassChanges },
  { key: 'to-cua-toi', label: () => 'Tổ của tôi', visible: (c) => c.manageDepartment && !c.isAdmin }
]

export function manageTabsFor(c: Capabilities): { key: ManageTabKey; label: string }[] {
  return MANAGE_TABS.filter((t) => t.visible(c)).map((t) => ({ key: t.key, label: t.label(c) }))
}
