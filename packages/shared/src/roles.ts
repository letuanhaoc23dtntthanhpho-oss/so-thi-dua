import { Role } from './enums'

/** Quản trị viên, Hiệu trưởng và Phó hiệu trưởng được xem là vai trò quản lý cấp trường. */
export function isAdminRole(role: Role): boolean {
  return role === Role.ADMIN || role === Role.PRINCIPAL || role === Role.VICE_PRINCIPAL
}

/** Bảo vệ: không phải giáo viên, chỉ thao tác Ra ngoài ở cổng. */
export function isGuardRole(role: Role): boolean {
  return role === Role.GUARD
}

/** Nhãn tiếng Việt hiển thị cho từng vai trò. */
export const ROLE_LABEL: Record<Role, string> = {
  [Role.STUDENT]: 'Học sinh',
  [Role.TEACHER]: 'Giáo viên',
  [Role.VICE_PRINCIPAL]: 'Phó hiệu trưởng',
  [Role.PRINCIPAL]: 'Hiệu trưởng',
  [Role.ADMIN]: 'Quản trị viên',
  [Role.GUARD]: 'Bảo vệ'
}
