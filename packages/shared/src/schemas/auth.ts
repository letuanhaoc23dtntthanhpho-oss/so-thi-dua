import { z } from 'zod'

import { studentProfileSchema } from '../student-profile'

const email = z.string().trim().toLowerCase().pipe(z.string().email('Email không hợp lệ'))
const password = z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự').max(72, 'Mật khẩu tối đa 72 ký tự')
const fullName = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập họ tên')
  .max(100, 'Họ tên tối đa 100 ký tự')

export const registerSchema = z
  .object({
    fullName,
    role: z.enum(['STUDENT', 'TEACHER']).default('STUDENT'),
    classId: z.string().uuid().optional(),
    email,
    password,
    profile: studentProfileSchema.optional(),
    acceptPrivacy: z.literal(true, { error: 'Vui lòng đồng ý với Chính sách quyền riêng tư' })
  })
  .superRefine((v, ctx) => {
    if (v.role === 'STUDENT' && !v.classId) {
      ctx.addIssue({ code: 'custom', path: ['classId'], message: 'Vui lòng chọn lớp' })
    }
    if (v.role === 'STUDENT' && !v.profile) {
      ctx.addIssue({ code: 'custom', path: ['profile'], message: 'Vui lòng nhập hồ sơ học sinh' })
    }
  })
  .transform((v) => ({
    fullName: v.fullName,
    role: v.role,
    classId: v.role === 'STUDENT' ? v.classId : undefined,
    profile: v.role === 'STUDENT' ? v.profile : undefined,
    email: v.email,
    password: v.password
  }))
export type RegisterInput = z.infer<typeof registerSchema>
/** Kiểu body client gửi (có cceptPrivacy). */
export type RegisterRequest = z.input<typeof registerSchema>

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Vui lòng nhập mật khẩu')
})
export type LoginInput = z.infer<typeof loginSchema>

export const verifyEmailSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Mã gồm 6 chữ số') })
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>

export const updateNameSchema = z.object({ fullName })
export type UpdateNameInput = z.infer<typeof updateNameSchema>

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Vui lòng nhập mật khẩu')
})
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>

export const forgotPasswordSchema = z.object({ email })
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z.object({
  email,
  code: z.string().regex(/^\d{6}$/, 'Mã gồm 6 chữ số'),
  newPassword: password
})
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(72),
    newPassword: password
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại'
  })
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
