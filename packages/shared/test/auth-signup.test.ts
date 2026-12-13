import { describe, expect, it } from 'vitest'
import {
  AUTH_REDIRECT_ERRORS,
  GOOGLE_INTENTS,
  deleteAccountSchema,
  isInAppBrowser,
  registerSchema,
  signupSendCodeSchema,
  signupVerifyCodeSchema
} from '../src'

const base = { fullName: 'Cô Hoa', role: 'TEACHER', acceptPrivacy: true }

describe('registerSchema (đăng ký v2)', () => {
  it('không cần email; output không có email', () => {
    const r = registerSchema.parse({ ...base, password: '123456' })
    expect('email' in r).toBe(false)
    expect(r.password).toBe('123456')
  })
  it('password sai độ dài bị từ chối; thiếu password hợp lệ', () => {
    expect(registerSchema.safeParse({ ...base, password: '12345' }).success).toBe(false)
    expect(registerSchema.safeParse({ ...base, password: 'x'.repeat(73) }).success).toBe(false)
    const r = registerSchema.parse(base)
    expect(r.password).toBeUndefined()
  })
})

describe('registerSchema — Nhân viên', () => {
  it('STAFF đăng ký như giáo viên: không cần lớp, không cần hồ sơ học sinh', () => {
    const r = registerSchema.parse({ ...base, role: 'STAFF', password: '123456' })
    expect(r).toMatchObject({ role: 'STAFF', classId: undefined, profile: undefined })
  })
  it('vai trò khác STUDENT/TEACHER/STAFF bị từ chối', () => {
    for (const role of ['GUARD', 'ADMIN', 'PRINCIPAL']) {
      expect(registerSchema.safeParse({ ...base, role }).success).toBe(false)
    }
  })
})

describe('signup code schemas', () => {
  it('send-code chuẩn hóa email', () => {
    expect(signupSendCodeSchema.parse({ email: ' A@B.vn ' }).email).toBe('a@b.vn')
    expect(signupSendCodeSchema.safeParse({ email: 'x' }).success).toBe(false)
  })
  it('verify-code từ chối mã không đủ 6 chữ số', () => {
    expect(signupVerifyCodeSchema.safeParse({ email: 'a@b.vn', code: '12345' }).success).toBe(false)
    expect(signupVerifyCodeSchema.safeParse({ email: 'a@b.vn', code: '012345' }).success).toBe(true)
  })
})

describe('deleteAccountSchema', () => {
  it('password là tùy chọn', () => {
    expect(deleteAccountSchema.safeParse({}).success).toBe(true)
    expect(deleteAccountSchema.safeParse({ password: '' }).success).toBe(false)
  })
})

describe('hằng số Google', () => {
  it('GOOGLE_INTENTS và AUTH_REDIRECT_ERRORS', () => {
    expect(GOOGLE_INTENTS).toEqual(['signin', 'reauth_delete'])
    expect(Object.keys(AUTH_REDIRECT_ERRORS).sort()).toEqual(
      [
        'account_locked',
        'class_deleted',
        'google_cancelled',
        'google_failed',
        'google_linked_other',
        'google_rate_limited',
        'google_reauth_mismatch'
      ].sort()
    )
  })
})

describe('isInAppBrowser', () => {
  it('nhận Zalo/FB, bỏ qua Chrome', () => {
    expect(isInAppBrowser('Mozilla/5.0 (iPhone) Zalo iOS/12')).toBe(true)
    expect(isInAppBrowser('[FBAN/FBIOS;FBAV/1]')).toBe(true)
    expect(isInAppBrowser('foo instagram 1')).toBe(true)
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36')).toBe(
      false
    )
  })
})
