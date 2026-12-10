import type { Capabilities } from '@sotd/shared'

export type ManageTabKey = 'duyet' | 'tai-khoan'

export interface ManageTabDef {
  key: ManageTabKey
  label: (c: Capabilities) => string
  /** Tab hiện khi trả `true`. */
  visible: (c: Capabilities) => boolean
}

/**
 * Đăng ký tab Quản lý tài khoản (D-99): đúng hai tab. Thứ tự mảng = thứ tự hiển thị. Tab lạ trên URL ⇒ tab đầu.
 * Thêm tab mới: thêm một mục ở đây (khóa + điều kiện capability) và gắn component ở `MANAGE_TAB_PANELS`.
 */
export const MANAGE_TABS: readonly ManageTabDef[] = [
  { key: 'duyet', label: () => 'Duyệt tài khoản', visible: (c) => c.approveUsers },
  { key: 'tai-khoan', label: () => 'Danh sách tài khoản', visible: (c) => c.manageOrg }
]

export function manageTabsFor(c: Capabilities): { key: ManageTabKey; label: string }[] {
  return MANAGE_TABS.filter((t) => t.visible(c)).map((t) => ({ key: t.key, label: t.label(c) }))
}
