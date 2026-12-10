import { describe, expect, it } from 'vitest'
import { Role, isAdminRole, isGuardRole, ROLE_LABEL } from '../src'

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
      VICE_PRINCIPAL: 'Phó hiệu trưởng',
      PRINCIPAL: 'Hiệu trưởng',
      ADMIN: 'Quản trị viên',
      GUARD: 'Bảo vệ'
    })
  })
})

describe('isGuardRole', () => {
  it('chỉ GUARD', () => {
    expect(isGuardRole('GUARD')).toBe(true)
    expect(isGuardRole('TEACHER')).toBe(false)
  })
})
