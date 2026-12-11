import type { ComponentType } from 'react'
import { AnnouncementsTab } from './announcements/AnnouncementsTab'
import type { AcademicsTabKey } from './tabs'
import { LeaveTab } from './leave/LeaveTab'
import { TimetableTab } from './timetable/TimetableTab'

/**
 * Nội dung từng tab Học vụ (một dòng mỗi tab, không phải sửa AcademicsPage).
 */
export const ACADEMICS_TAB_PANELS: Record<AcademicsTabKey, ComponentType> = {
  'thoi-khoa-bieu': TimetableTab,
  'ra-vao-truong': LeaveTab,
  'thong-bao': AnnouncementsTab
}
