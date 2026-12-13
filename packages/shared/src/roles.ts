import { Role } from './enums'

/** Quản trị viên, Hiệu trưởng và Phó hiệu trưởng được xem là vai trò quản lý cấp trường. */
export function isAdminRole(role: Role): boolean {
  return role === Role.ADMIN || role === Role.PRINCIPAL || role === Role.VICE_PRINCIPAL
}

/** Bảo vệ: không phải giáo viên, chỉ thao tác Ra ngoài ở cổng. */
export function isGuardRole(role: Role): boolean {
  return role === Role.GUARD
}

/** Nhân viên (D-125): không phải giáo viên; không thấy nề nếp, hồ sơ học sinh, ra vào cổng. */
export function isStaffRole(role: Role): boolean {
  return role === Role.STAFF
}

/** Mọi vai trò giáo viên (dùng cho truy vấn `role: { in: TEACHER_ROLES }`). */
export const TEACHER_ROLES = [Role.TEACHER, Role.HOMEROOM_TEACHER] as const

/** Là giáo viên (Giáo viên hoặc Giáo viên chủ nhiệm). */
export function isTeacherRole(role: Role): boolean {
  return role === Role.TEACHER || role === Role.HOMEROOM_TEACHER
}

/** Nhãn tiếng Việt hiển thị cho từng vai trò. */
export const ROLE_LABEL: Record<Role, string> = {
  [Role.STUDENT]: 'Học sinh',
  [Role.TEACHER]: 'Giáo viên',
  [Role.HOMEROOM_TEACHER]: 'Giáo viên chủ nhiệm',
  [Role.VICE_PRINCIPAL]: 'Phó hiệu trưởng',
  [Role.PRINCIPAL]: 'Hiệu trưởng',
  [Role.ADMIN]: 'Quản trị viên',
  [Role.GUARD]: 'Bảo vệ',
  [Role.STAFF]: 'Nhân viên'
}
