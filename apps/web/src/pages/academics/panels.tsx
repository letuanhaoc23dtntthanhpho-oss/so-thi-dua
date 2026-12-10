import type { ComponentType } from 'react'
import { AnnouncementsTab } from './announcements/AnnouncementsTab'
import type { AcademicsTabKey } from './tabs'
import { LeaveTab } from './leave/LeaveTab'
import { TimetableTab } from './timetable/TimetableTab'

/**
 * Nội dung từng tab Học vụ. Mỗi tab ánh xạ tới một component
 * (thêm/đổi tab chỉ sửa một dòng ở đây, không phải sửa AcademicsPage).
 */
export const ACADEMICS_TAB_PANELS: Record<AcademicsTabKey, ComponentType> = {
  lich: TimetableTab,
  'ra-ngoai': LeaveTab,
  'thong-bao': AnnouncementsTab
}
