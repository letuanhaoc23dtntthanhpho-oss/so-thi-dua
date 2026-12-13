// Các enum dùng chung, sinh từ docs/THIET_KE.md §3 (Prisma schema).
// Dùng dạng "as const" object + type cùng tên để dùng được ở cả runtime (giá trị) và type-level.

export const Role = {
  STUDENT: 'STUDENT',
  TEACHER: 'TEACHER',
  HOMEROOM_TEACHER: 'HOMEROOM_TEACHER', // Giáo viên chủ nhiệm (D-105)
  VICE_PRINCIPAL: 'VICE_PRINCIPAL',
  PRINCIPAL: 'PRINCIPAL',
  ADMIN: 'ADMIN', // Quản trị viên hệ thống, tài khoản riêng, tách khỏi Hiệu trưởng (D-29)
  GUARD: 'GUARD', // Bảo vệ: chỉ xem/xác nhận Ra ngoài ở cổng
  STAFF: 'STAFF' // Nhân viên (kế toán, văn thư, y tế...): xem Thông báo, không thuộc nề nếp/ra vào cổng (D-125)
} as const
export type Role = (typeof Role)[keyof typeof Role]

export const Gender = {
  MALE: 'MALE',
  FEMALE: 'FEMALE'
} as const
export type Gender = (typeof Gender)[keyof typeof Gender]

export const UserStatus = {
  UNVERIFIED: 'UNVERIFIED',
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  REJECTED: 'REJECTED'
} as const
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus]

export const TargetKind = {
  CLASS: 'CLASS', // đối tượng chấm là các lớp
  CUSTOM: 'CUSTOM' // danh sách riêng (phòng, khu vực, vườn rau...)
} as const
export type TargetKind = (typeof TargetKind)[keyof typeof TargetKind]

export const EvaluationSource = {
  MANUAL: 'MANUAL',
  SKIP: 'SKIP',
  REMINDER: 'REMINDER'
} as const
export type EvaluationSource = (typeof EvaluationSource)[keyof typeof EvaluationSource]

export const AppealStatus = {
  OPEN: 'OPEN',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED'
} as const
export type AppealStatus = (typeof AppealStatus)[keyof typeof AppealStatus]

export const AppealSubmitterKind = {
  HOMEROOM: 'HOMEROOM',
  MONITOR: 'MONITOR'
} as const
export type AppealSubmitterKind = (typeof AppealSubmitterKind)[keyof typeof AppealSubmitterKind]

export const DaySession = {
  MORNING: 'MORNING',
  AFTERNOON: 'AFTERNOON'
} as const
export type DaySession = (typeof DaySession)[keyof typeof DaySession]

export const Priority = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  HIGH: 'HIGH',
  URGENT: 'URGENT'
} as const
export type Priority = (typeof Priority)[keyof typeof Priority]

export const LeaveStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED'
} as const
export type LeaveStatus = (typeof LeaveStatus)[keyof typeof LeaveStatus]
