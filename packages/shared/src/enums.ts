// Các enum dùng chung, sinh từ docs/THIET_KE.md §3 (Prisma schema).
// Dùng dạng "as const" object + type cùng tên để dùng được ở cả runtime (giá trị) và type-level.

export const Role = {
  STUDENT: 'STUDENT',
  TEACHER: 'TEACHER',
  VICE_PRINCIPAL: 'VICE_PRINCIPAL',
  PRINCIPAL: 'PRINCIPAL',
  ADMIN: 'ADMIN', // Quản trị viên hệ thống, tài khoản riêng, tách khỏi Hiệu trưởng (D-29)
  GUARD: 'GUARD' // Bảo vệ: chỉ xem/xác nhận Ra ngoài ở cổng
} as const
export type Role = (typeof Role)[keyof typeof Role]

export const UserStatus = {
  UNVERIFIED: 'UNVERIFIED',
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  REJECTED: 'REJECTED'
} as const
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus]

export const ScoringTab = {
  DORM: 'DORM',
  AREA: 'AREA',
  CLASS: 'CLASS'
} as const
export type ScoringTab = (typeof ScoringTab)[keyof typeof ScoringTab]

export const RoomKind = {
  DORM: 'DORM',
  FUNCTIONAL: 'FUNCTIONAL'
} as const
export type RoomKind = (typeof RoomKind)[keyof typeof RoomKind]

export const EvaluationSource = {
  AI: 'AI',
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

export const RequestStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED'
} as const
export type RequestStatus = (typeof RequestStatus)[keyof typeof RequestStatus]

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

export const AiUsageKind = {
  SCORING: 'SCORING'
} as const
export type AiUsageKind = (typeof AiUsageKind)[keyof typeof AiUsageKind]

export const LeaveStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED'
} as const
export type LeaveStatus = (typeof LeaveStatus)[keyof typeof LeaveStatus]
