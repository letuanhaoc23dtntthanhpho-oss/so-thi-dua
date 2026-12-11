import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AdminUserDto, Paged, Role } from '@sotd/shared'
import { apiFetch } from './client'

export const ADMIN_USERS_KEY = ['admin', 'users'] as const

/** `params` = `params` của `useTableState` (bộ lọc đã áp dụng + page + pageSize). */
export function useAdminUsers(params: Record<string, string>) {
  return useQuery({
    queryKey: [...ADMIN_USERS_KEY, params],
    queryFn: () => apiFetch<Paged<AdminUserDto>>(`/admin/users?${new URLSearchParams(params)}`),
    placeholderData: keepPreviousData
  })
}

function useUserAction<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ADMIN_USERS_KEY })
      await qc.invalidateQueries({ queryKey: ['classes'] })
    }
  })
}

export function useSetUserRole() {
  return useUserAction((v: { id: string; role: Role; classId?: string }) =>
    apiFetch(`/admin/users/${v.id}/role`, {
      method: 'PUT',
      body: v.classId ? { role: v.role, classId: v.classId } : { role: v.role }
    })
  )
}

export const useLockUser = () =>
  useUserAction((id: string) => apiFetch(`/admin/users/${id}/lock`, { method: 'POST' }))
export const useUnlockUser = () =>
  useUserAction((id: string) => apiFetch(`/admin/users/${id}/unlock`, { method: 'POST' }))
export const useDeleteUser = () =>
  useUserAction((id: string) => apiFetch(`/admin/users/${id}`, { method: 'DELETE' }))
export const useRestoreUser = () =>
  useUserAction((id: string) => apiFetch(`/admin/users/${id}/restore`, { method: 'POST' }))
export const useUnlinkGoogle = () =>
  useUserAction((id: string) => apiFetch(`/admin/users/${id}/unlink-google`, { method: 'POST' }))
