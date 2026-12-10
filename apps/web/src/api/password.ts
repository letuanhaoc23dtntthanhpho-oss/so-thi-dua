import { useMutation } from '@tanstack/react-query'
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  ResetPasswordInput,
  TemporaryPasswordDto
} from '@sotd/shared'
import { apiFetch } from './client'

/** Luôn 204, không cho biết email có tồn tại hay không. */
export function useForgotPassword() {
  return useMutation({
    mutationFn: (body: ForgotPasswordInput) =>
      apiFetch<void>('/auth/password/forgot', { method: 'POST', body })
  })
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (body: ResetPasswordInput) =>
      apiFetch<void>('/auth/password/reset', { method: 'POST', body })
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: ChangePasswordInput) =>
      apiFetch<void>('/account/password', { method: 'POST', body })
  })
}

export function useAdminResetPassword() {
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TemporaryPasswordDto>(`/admin/users/${id}/reset-password`, { method: 'POST' })
  })
}
