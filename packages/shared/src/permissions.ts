import { Role } from './enums'
import { isAdminRole } from './roles'

export type CapabilityInput = {
  role: Role
  isRedFlag: boolean
  isDisciplineTeacher: boolean
  homeroomClassIds: string[]
  leadDepartmentId: string | null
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
  decideClassChanges: boolean
  manageOrg: boolean
  manageAcademics: boolean
  viewAcademics: boolean
  manageDepartment: boolean
  requestClassChange: boolean
  viewLeave: boolean
  requestLeave: boolean
  requestLeaveForClassmates: boolean
  approveLeave: boolean
  confirmGate: boolean
}

/**
 * Ma trận quyền theo docs/THIET_KE.md §2.3. Ô có phạm vi (lớp CN, Tổ mình...) trả `true`;
 * API tự kiểm tra phạm vi cụ thể.
 */
export function computeCapabilities(i: CapabilityInput): Capabilities {
  const isAdmin = isAdminRole(i.role)
  const isStudent = i.role === Role.STUDENT
  const isTeacher = i.role === Role.TEACHER
  const isHomeroom = isTeacher && i.homeroomClassIds.length > 0
  const isLead = isTeacher && i.leadDepartmentId !== null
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
    decideClassChanges: isHomeroom || isAdmin,
    manageOrg: isAdmin,
    manageAcademics: staff,
    viewAcademics: !isGuard,
    manageDepartment: isLead || isAdmin,
    requestClassChange: isStudent,
    viewLeave: isStudent || isHomeroom || isAdmin || isGuard,
    requestLeave: isStudent,
    requestLeaveForClassmates: isStudent && i.monitorClassId !== null,
    approveLeave: isHomeroom || isAdmin,
    confirmGate: isGuard || isHomeroom || isAdmin
  }
}

export type SummaryScope =
  { kind: 'ALL' } | { kind: 'CLASSES'; classIds: string[] } | { kind: 'NONE' }

/** Phạm vi lớp xem được ở Tổng kết điểm nề nếp (D-80). */
export function summaryScopeOf(i: CapabilityInput & { classId: string | null }): SummaryScope {
  if (i.role === Role.GUARD) return { kind: 'NONE' }
  if (isAdminRole(i.role) || (i.role === Role.STUDENT && i.isRedFlag)) return { kind: 'ALL' }
  if (i.role === Role.TEACHER && i.isDisciplineTeacher) return { kind: 'ALL' }
  if (i.role === Role.STUDENT) {
    return { kind: 'CLASSES', classIds: i.classId ? [i.classId] : [] }
  }
  if (i.role === Role.TEACHER && i.homeroomClassIds.length > 0) {
    return { kind: 'CLASSES', classIds: i.homeroomClassIds }
  }
  return { kind: 'ALL' }
}
