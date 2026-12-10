import type { ComponentType } from 'react'
import { AccountsTab } from './accounts/AccountsTab'
import { ApprovalsTab } from './ApprovalsTab'
import type { ManageTabKey } from './tabs'

/** Nội dung từng tab Quản lý tài khoản (một dòng ở đây, không phải sửa ManagePage). */
export const MANAGE_TAB_PANELS: Record<ManageTabKey, ComponentType> = {
  duyet: ApprovalsTab,
  'tai-khoan': AccountsTab
}
