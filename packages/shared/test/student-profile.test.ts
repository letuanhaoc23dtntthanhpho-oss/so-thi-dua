import { describe, expect, it } from 'vitest'
import {
  ETHNICITIES,
  ageOnDay,
  isStudentBirthDate,
  parseVnDate,
  registerSchema,
  studentProfileSchema
} from '../src'

const ok = {
  gender: 'MALE',
  dateOfBirth: '2012-05-20',
  ethnicity: 'Tày',
  nationalId: '022012000123',
  parentPhone: '0912345678'
}

describe('studentProfileSchema', () => {
  it('hợp lệ, SĐT HS có thể trống', () => {
    expect(studentProfileSchema.safeParse(ok).success).toBe(true)
    expect(studentProfileSchema.safeParse({ ...ok, phone: '' }).success).toBe(true)
    expect(studentProfileSchema.safeParse({ ...ok, phone: '0987654321' }).success).toBe(true)
  })
  it('từ chối CCCD, SĐT, dân tộc, ngày sinh sai', () => {
    expect(studentProfileSchema.safeParse({ ...ok, nationalId: '12345' }).success).toBe(false)
    expect(studentProfileSchema.safeParse({ ...ok, parentPhone: '123' }).success).toBe(false)
    expect(studentProfileSchema.safeParse({ ...ok, phone: '12' }).success).toBe(false)
    expect(studentProfileSchema.safeParse({ ...ok, ethnicity: 'Xyz' }).success).toBe(false)
    expect(studentProfileSchema.safeParse({ ...ok, dateOfBirth: '2012-02-30' }).success).toBe(false)
    expect(studentProfileSchema.safeParse({ ...ok, dateOfBirth: '1990-01-01' }).success).toBe(false)
    expect(studentProfileSchema.safeParse({ ...ok, gender: 'X' }).success).toBe(false)
  })
})

describe('tuổi và ngày', () => {
  it('tính tuổi tròn năm', () => {
    expect(ageOnDay('2012-05-20', '2026-05-19')).toBe(13)
    expect(ageOnDay('2012-05-20', '2026-05-20')).toBe(14)
    expect(isStudentBirthDate('2016-12-10', '2026-12-10')).toBe(true)
    expect(isStudentBirthDate('2017-12-11', '2026-12-10')).toBe(false)
    expect(isStudentBirthDate('2003-12-10', '2026-12-10')).toBe(false)
  })
  it('parseVnDate', () => {
    expect(parseVnDate('05/03/2012')).toBe('2012-03-05')
    expect(parseVnDate('5/3/2012')).toBe('2012-03-05')
    expect(parseVnDate('31/02/2012')).toBeNull()
    expect(parseVnDate('2012-03-05')).toBeNull()
  })
  it('có 54 dân tộc, Kinh đứng đầu, không trùng', () => {
    expect(ETHNICITIES).toHaveLength(54)
    expect(ETHNICITIES[0]).toBe('Kinh')
    expect(new Set(ETHNICITIES).size).toBe(54)
  })
})

describe('registerSchema với hồ sơ', () => {
  const base = {
    fullName: 'An',
    email: 'a@b.vn',
    password: '123456',
    acceptPrivacy: true,
    classId: crypto.randomUUID()
  }
  it('HS thiếu hồ sơ ⇒ lỗi ở profile', () => {
    const r = registerSchema.safeParse(base)
    expect(r.success).toBe(false)
    expect(r.error!.issues.some((i) => i.path[0] === 'profile')).toBe(true)
  })
  it('HS có hồ sơ ⇒ giữ profile; GV ⇒ bỏ', () => {
    expect(registerSchema.parse({ ...base, profile: ok }).profile?.nationalId).toBe('022012000123')
    expect(registerSchema.parse({ ...base, role: 'TEACHER', profile: ok }).profile).toBeUndefined()
  })
})
