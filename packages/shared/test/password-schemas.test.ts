import { describe, expect, it } from 'vitest'
import {
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema
} from '../src/schemas/auth'

const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.error?.issues[0]?.message

describe('password schemas', () => {
  it('forgotPasswordSchema chuẩn hóa email', () => {
    expect(forgotPasswordSchema.parse({ email: '  An@Truong.VN ' }).email).toBe('an@truong.vn')
  })
  it('resetPasswordSchema kiểm mã 6 chữ số và mật khẩu mới', () => {
    const ok = { email: 'a@b.vn', code: '123456', newPassword: '123456' }
    expect(resetPasswordSchema.safeParse(ok).success).toBe(true)
    expect(msg(resetPasswordSchema.safeParse({ ...ok, code: '12345' }))).toBe('Mã gồm 6 chữ số')
    expect(msg(resetPasswordSchema.safeParse({ ...ok, newPassword: '12345' }))).toBe(
      'Mật khẩu tối thiểu 6 ký tự'
    )
  })
  it('changePasswordSchema: mật khẩu mới phải khác hiện tại', () => {
    const r = changePasswordSchema.safeParse({
      currentPassword: 'matkhau123',
      newPassword: 'matkhau123'
    })
    expect(r.success).toBe(false)
    expect(r.error!.issues[0]).toMatchObject({
      path: ['newPassword'],
      message: 'Mật khẩu mới phải khác mật khẩu hiện tại'
    })
  })
  it('changePasswordSchema: thiếu mật khẩu hiện tại', () => {
    const r = changePasswordSchema.safeParse({ currentPassword: '', newPassword: 'matkhau456' })
    expect(msg(r)).toBe('Vui lòng nhập mật khẩu hiện tại')
  })
  it('changePasswordSchema hợp lệ', () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'cu1234', newPassword: 'moi1234' }).success
    ).toBe(true)
  })
})
