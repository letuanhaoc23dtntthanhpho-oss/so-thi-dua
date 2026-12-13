import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AuthProviders,
  Capabilities,
  LoginInput,
  RegisterRequest,
  Role,
  SignupTicket,
  UserStatus
} from '@sotd/shared'
import { apiFetch } from './client'
import { clearAllDrafts } from '../pages/staff-eval/draft-storage'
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
    hasPassword: boolean
    googleLinked: boolean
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
    if (err instanceof ApiError && err.status === 401) {
      clearAllDrafts()
      return null
    }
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
  request: (vars: TVars) => Promise<TRes>,
  extra?: { onSuccess?: () => void }
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: (me) => {
      qc.setQueryData(ME_KEY, me)
      extra?.onSuccess?.()
    }
  })
}

export function useLogin() {
  return useMeMutation((body: LoginInput) =>
    apiFetch<MeResponse>('/auth/login', { method: 'POST', body })
  )
}

export const SIGNUP_TICKET_KEY = ['signup-ticket'] as const

export function useRegister() {
  const qc = useQueryClient()
  return useMeMutation(
    (body: RegisterRequest) => apiFetch<MeResponse>('/auth/register', { method: 'POST', body }),
    { onSuccess: () => qc.setQueryData(SIGNUP_TICKET_KEY, null) }
  )
}

export function useSignupSendCode() {
  return useMutation({
    mutationFn: (body: { email: string }) =>
      apiFetch<void>('/auth/signup/send-code', { method: 'POST', body })
  })
}

export function useSignupVerifyCode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; code: string }) =>
      apiFetch<SignupTicket>('/auth/signup/verify-code', { method: 'POST', body }),
    onSuccess: (ticket) => qc.setQueryData(SIGNUP_TICKET_KEY, ticket)
  })
}

/** `null` khi chưa có vé (404 signup_ticket_missing). */
export function useSignupTicket() {
  return useQuery({
    queryKey: SIGNUP_TICKET_KEY,
    queryFn: async (): Promise<SignupTicket | null> => {
      try {
        return await apiFetch<SignupTicket>('/auth/signup/ticket')
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null
        throw err
      }
    },
    retry: shouldRetry
  })
}

export function useDiscardSignupTicket() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/signup/ticket', { method: 'DELETE' }),
    onSuccess: () => qc.setQueryData(SIGNUP_TICKET_KEY, null)
  })
}

/** `assistant` phụ thuộc người xem (ASSISTANT_AUDIENCE) nên khóa truy vấn gồm id người dùng: đăng nhập/đăng xuất tự tải lại. */
export function useAuthProviders() {
  const userId = useMe().data?.user.id ?? 'guest'
  return useQuery({
    queryKey: ['auth-providers', userId],
    queryFn: () => apiFetch<AuthProviders>('/auth/providers'),
    staleTime: 5 * 60_000
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/logout', { method: 'POST' }),
    // Dù máy chủ lỗi vẫn xóa phiên cục bộ để người dùng thoát ra được.
    onSettled: () => {
      clearAllDrafts()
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
