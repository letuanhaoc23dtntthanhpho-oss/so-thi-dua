import { describe, expect, it } from 'vitest'
import { Role, isAdminRole, isGuardRole, isStaffRole, isTeacherRole, ROLE_LABEL } from '../src'

describe('isAdminRole', () => {
  it('chỉ Quản trị viên, Hiệu trưởng và Phó hiệu trưởng là quản lý', () => {
    expect(isAdminRole(Role.ADMIN)).toBe(true)
    expect(isAdminRole(Role.PRINCIPAL)).toBe(true)
    expect(isAdminRole(Role.VICE_PRINCIPAL)).toBe(true)
    expect(isAdminRole(Role.TEACHER)).toBe(false)
    expect(isAdminRole(Role.STUDENT)).toBe(false)
    expect(isAdminRole('GUARD')).toBe(false)
  })
})

describe('ROLE_LABEL', () => {
  it('có nhãn tiếng Việt cho mọi vai trò', () => {
    expect(ROLE_LABEL).toEqual({
      STUDENT: 'Học sinh',
      TEACHER: 'Giáo viên',
      HOMEROOM_TEACHER: 'Giáo viên chủ nhiệm',
      VICE_PRINCIPAL: 'Phó hiệu trưởng',
      PRINCIPAL: 'Hiệu trưởng',
      ADMIN: 'Quản trị viên',
      GUARD: 'Bảo vệ',
      STAFF: 'Nhân viên'
    })
  })
})

describe('isGuardRole', () => {
  it('chỉ GUARD', () => {
    expect(isGuardRole('GUARD')).toBe(true)
    expect(isGuardRole('TEACHER')).toBe(false)
  })
})

describe('isStaffRole', () => {
  it('chỉ STAFF; không phải giáo viên, không phải quản lý', () => {
    expect(isStaffRole('STAFF')).toBe(true)
    expect(isStaffRole('GUARD')).toBe(false)
    expect(isTeacherRole('STAFF')).toBe(false)
    expect(isAdminRole('STAFF')).toBe(false)
  })
})

describe('isTeacherRole', () => {
  it('Giáo viên và GVCN đều là giáo viên', () => {
    expect(isTeacherRole('TEACHER')).toBe(true)
    expect(isTeacherRole('HOMEROOM_TEACHER')).toBe(true)
    expect(isTeacherRole('STUDENT')).toBe(false)
    expect(isTeacherRole('ADMIN')).toBe(false)
  })
})
