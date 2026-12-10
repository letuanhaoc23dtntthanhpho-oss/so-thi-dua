import { describe, expect, it } from 'vitest'
import { loginSchema, registerSchema, verifyEmailSchema } from '../src/schemas/auth'

describe('auth schemas', () => {
  it('HS thiếu lớp bị lỗi ở classId', () => {
    const r = registerSchema.safeParse({
      fullName: 'An',
      email: 'a@b.vn',
      password: '123456',
      acceptPrivacy: true
    })
    expect(r.success).toBe(false)
    expect(r.error!.issues[0]).toMatchObject({ path: ['classId'], message: 'Vui lòng chọn lớp' })
  })
  it('GV gửi classId thì bị bỏ', () => {
    const r = registerSchema.parse({
      fullName: 'Cô Hoa',
      role: 'TEACHER',
      classId: crypto.randomUUID(),
      email: 'H@b.vn',
      password: '123456',
      acceptPrivacy: true
    })
    expect(r.classId).toBeUndefined()
    expect(r.email).toBe('h@b.vn')
  })
  it('mật khẩu 5 ký tự và họ tên toàn khoảng trắng bị từ chối', () => {
    expect(
      registerSchema.safeParse({
        fullName: '   ',
        role: 'TEACHER',
        email: 'a@b.vn',
        password: '123456',
        acceptPrivacy: true
      }).success
    ).toBe(false)
    expect(
      registerSchema.safeParse({
        fullName: 'An',
        role: 'TEACHER',
        email: 'a@b.vn',
        password: '12345',
        acceptPrivacy: true
      }).success
    ).toBe(false)
  })
  it('bắt buộc đồng ý quyền riêng tư (D-73)', () => {
    const base = { fullName: 'Cô Hoa', role: 'TEACHER', email: 'h@b.vn', password: '123456' }
    for (const extra of [{}, { acceptPrivacy: false }]) {
      const r = registerSchema.safeParse({ ...base, ...extra })
      expect(r.success).toBe(false)
      expect(r.error!.issues.map((i) => i.message)).toContain(
        'Vui lòng đồng ý với Chính sách quyền riêng tư'
      )
    }
    const ok = registerSchema.parse({ ...base, acceptPrivacy: true })
    expect('acceptPrivacy' in ok).toBe(false)
  })
  it('mã OTP phải đúng 6 chữ số', () => {
    expect(verifyEmailSchema.safeParse({ code: '12345a' }).success).toBe(false)
    expect(verifyEmailSchema.safeParse({ code: '012345' }).success).toBe(true)
  })
  it('loginSchema chuẩn hóa email', () => {
    expect(loginSchema.parse({ email: ' A@B.vn ', password: 'x' }).email).toBe('a@b.vn')
  })
})
