import { Role } from './enums'
import { isAdminRole, isTeacherRole } from './roles'

export type CapabilityInput = {
  role: Role
  isRedFlag: boolean
  isDisciplineTeacher: boolean
  homeroomClassIds: string[]
  monitorClassId: string | null
}

export type Capabilities = {
  isAdmin: boolean
  viewDisciplineSummary: boolean
  editAnyScore: boolean
  manageCriteria: boolean
  manageRedFlags: boolean
  manageDisciplineTeachers: boolean
  score: boolean
  submitAppeals: boolean
  viewAppeals: boolean
  handleAppeals: boolean
  approveUsers: boolean
  manageOrg: boolean
  manageAcademics: boolean
  viewAcademics: boolean
  viewLeave: boolean
  requestLeave: boolean
  requestLeaveForClassmates: boolean
  approveLeave: boolean
  confirmGate: boolean
  /** Xem/sửa hồ sơ học sinh (D-105): Quản lý hoặc GVCN (API kiểm lớp cụ thể). */
  viewStudentProfiles: boolean
}

/**
 * Ma trận quyền theo docs/THIET_KE.md §2.3. Ô có phạm vi (lớp CN...) trả `true`;
 * API tự kiểm tra phạm vi cụ thể.
 */
export function computeCapabilities(i: CapabilityInput): Capabilities {
  const isAdmin = isAdminRole(i.role)
  const isStudent = i.role === Role.STUDENT
  const isTeacher = isTeacherRole(i.role)
  const isHomeroom = i.role === Role.HOMEROOM_TEACHER && i.homeroomClassIds.length > 0
  const redFlag = isStudent && i.isRedFlag
  const discipline = isTeacher && i.isDisciplineTeacher
  const staff = isTeacher || isAdmin
  const isGuard = i.role === Role.GUARD

  return {
    isAdmin,
    viewDisciplineSummary: !isGuard,
    editAnyScore: i.role === Role.ADMIN || discipline,
    manageCriteria: isAdmin || discipline,
    manageRedFlags: isAdmin || discipline,
    manageDisciplineTeachers: isAdmin,
    score: redFlag || discipline,
    submitAppeals: (isStudent && i.monitorClassId !== null) || isHomeroom,
    viewAppeals: redFlag || discipline,
    handleAppeals: discipline,
    approveUsers: isHomeroom || isAdmin,
    manageOrg: isAdmin,
    manageAcademics: staff,
    viewAcademics: !isGuard,
    viewLeave: isStudent || isHomeroom || isAdmin || isGuard,
    requestLeave: isStudent,
    requestLeaveForClassmates: isStudent && i.monitorClassId !== null,
    approveLeave: isHomeroom || isAdmin,
    confirmGate: isGuard || isHomeroom || isAdmin,
    viewStudentProfiles: isAdmin || isHomeroom
  }
}

export type SummaryScope =
  { kind: 'ALL' } | { kind: 'CLASSES'; classIds: string[] } | { kind: 'NONE' }

/** Phạm vi lớp xem được ở Tổng kết điểm nề nếp (D-80). */
export function summaryScopeOf(i: CapabilityInput & { classId: string | null }): SummaryScope {
  if (i.role === Role.GUARD) return { kind: 'NONE' }
  if (isAdminRole(i.role) || (i.role === Role.STUDENT && i.isRedFlag)) return { kind: 'ALL' }
  if (isTeacherRole(i.role) && i.isDisciplineTeacher) return { kind: 'ALL' }
  if (i.role === Role.STUDENT) {
    return { kind: 'CLASSES', classIds: i.classId ? [i.classId] : [] }
  }
  if (i.role === Role.HOMEROOM_TEACHER && i.homeroomClassIds.length > 0) {
    return { kind: 'CLASSES', classIds: i.homeroomClassIds }
  }
  return { kind: 'ALL' }
}
