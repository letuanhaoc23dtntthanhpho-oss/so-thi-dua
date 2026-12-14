import type { Capabilities } from '@sotd/shared'

export type StaffEvalTabKey =
  | 'phieu-cua-toi'
  | 'ca-nam'
  | 'to-cua-toi'
  | 'giao-viec'
  | 'xep-loai'
  | 'kien-nghi'
  | 'tien-do'
  | 'cau-hinh'

interface TabDef {
  key: StaffEvalTabKey
  label: (c: Capabilities) => string
  visible: (c: Capabilities) => boolean
}

/** Thứ tự mảng = thứ tự hiển thị. */
export const STAFF_EVAL_TABS: readonly TabDef[] = [
  { key: 'phieu-cua-toi', label: () => 'Phiếu của tôi', visible: (c) => c.selfEvaluate },
  { key: 'ca-nam', label: () => 'Cả năm của tôi', visible: (c) => c.selfEvaluate },
  {
    key: 'to-cua-toi',
    label: (c) => (c.approveStaffEval ? 'Toàn trường' : 'Tổ của tôi'),
    visible: (c) => c.reviewStaff
  },
  { key: 'giao-viec', label: () => 'Giao việc', visible: (c) => c.reviewStaff },
  { key: 'xep-loai', label: () => 'Xếp loại quý, năm', visible: (c) => c.reviewStaff },
  { key: 'kien-nghi', label: () => 'Kiến nghị', visible: (c) => c.approveStaffEval },
  {
    key: 'tien-do',
    label: () => 'Tiến độ nộp',
    // Quản trị, PHT không phụ trách tổ: chỉ xem tiến độ nộp, không thấy điểm.
    visible: (c) => c.manageStaffEvalConfig && !c.reviewStaff
  },
  { key: 'cau-hinh', label: () => 'Cấu hình', visible: (c) => c.manageStaffEvalConfig }
]

export const STAFF_EVAL_ROOT = '/danh-gia'

export const hasStaffEvalAccess = (c: Capabilities) => STAFF_EVAL_TABS.some((t) => t.visible(c))

export function staffEvalTabsFor(c: Capabilities): { key: StaffEvalTabKey; label: string }[] {
  return STAFF_EVAL_TABS.filter((t) => t.visible(c)).map((t) => ({ key: t.key, label: t.label(c) }))
}
