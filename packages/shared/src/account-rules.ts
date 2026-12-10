import { Role } from './enums'
import { isAdminRole } from './roles'

/**
 * Ai được đặt vai trò `next` cho tài khoản đang có vai trò `target` (D-30).
 * Chỉ ADMIN cấp/thu hồi ADMIN. "Không tự đổi vai trò mình" và "không còn 0 ADMIN" kiểm ở service.
 */
export function canAssignRole(actor: Role, target: Role, next: Role): boolean {
  if (!isAdminRole(actor)) return false
  if (target === Role.ADMIN || next === Role.ADMIN) return actor === Role.ADMIN
  return true
}
