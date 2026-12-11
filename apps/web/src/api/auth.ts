import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  Capabilities,
  LoginInput,
  RegisterRequest,
  Role,
  UserStatus,
  VerifyEmailInput
} from '@sotd/shared'
import { apiFetch } from './client'
import { ApiError } from '../lib/errors'
import { shouldRetry } from '../lib/query-client'

/** Khớp `MeResponse` của API. Ngày giờ là chuỗi ISO. */
export interface MeResponse {
  user: {
    id: string
    email: string
    fullName: string
    role: Role
    status: UserStatus
    isRedFlag: boolean
    isDisciplineTeacher: boolean
    classId: string | null
    className: string | null
    rejectCount: number
    lastRejectedAt: string | null
    emailVerifiedAt: string | null
    deletedAt: string | null
  }
  capabilities: Capabilities
  homeroomClasses: { id: string; name: string }[]
}

export interface PublicClass {
  id: string
  name: string
}

export const ME_KEY = ['me'] as const

/** `null` khi chưa đăng nhập (401). */
export async function fetchMe(): Promise<MeResponse | null> {
  try {
    return await apiFetch<MeResponse>('/auth/me')
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  }
}

export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: fetchMe, retry: shouldRetry, staleTime: 60_000 })
}

export function usePublicClasses() {
  return useQuery({
    queryKey: ['public', 'classes'],
    queryFn: () => apiFetch<PublicClass[]>('/public/classes'),
    staleTime: 5 * 60_000
  })
}

function useMeMutation<TVars, TRes extends MeResponse = MeResponse>(
  request: (vars: TVars) => Promise<TRes>
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: (me) => qc.setQueryData(ME_KEY, me)
  })
}

export function useLogin() {
  return useMeMutation((body: LoginInput) =>
    apiFetch<MeResponse>('/auth/login', { method: 'POST', body })
  )
}

export function useRegister() {
  return useMeMutation((body: RegisterRequest) =>
    apiFetch<MeResponse & { mailSent?: boolean }>('/auth/register', { method: 'POST', body })
  )
}

export function useVerifyEmail() {
  return useMeMutation((body: VerifyEmailInput) =>
    apiFetch<MeResponse>('/auth/verify-email', { method: 'POST', body })
  )
}

export function useResendOtp() {
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/resend-otp', { method: 'POST' })
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/logout', { method: 'POST' }),
    // Dù máy chủ lỗi vẫn xóa phiên cục bộ để người dùng thoát ra được.
    onSettled: () => {
      qc.setQueryData(ME_KEY, null)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] })
    }
  })
}

export function useUpdateName() {
  return useMeMutation((body: { fullName: string }) =>
    apiFetch<MeResponse>('/account', { method: 'PATCH', body })
  )
}

export function useResubmit() {
  return useMeMutation((_: void) => apiFetch<MeResponse>('/account/resubmit', { method: 'POST' }))
}
