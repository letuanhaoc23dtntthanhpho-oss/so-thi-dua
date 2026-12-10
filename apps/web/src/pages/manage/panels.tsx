import type { ComponentType } from 'react'
import { AccountsTab } from './accounts/AccountsTab'
import { ApprovalsTab } from './ApprovalsTab'
import { ClassChangesTab } from './ClassChangesTab'
import { ListsTab } from './ListsTab'
import { MyDepartmentTab } from './MyDepartmentTab'
import type { ManageTabKey } from './tabs'

/**
 * Nội dung từng tab Quản lý. Mỗi tab ánh xạ tới một component
 * (thêm/đổi tab chỉ sửa một dòng ở đây, không phải sửa ManagePage).
 */
export const MANAGE_TAB_PANELS: Record<ManageTabKey, ComponentType> = {
  duyet: ApprovalsTab,
  'danh-sach': ListsTab,
  'tai-khoan': AccountsTab,
  'doi-lop': ClassChangesTab,
  'to-cua-toi': MyDepartmentTab
}
