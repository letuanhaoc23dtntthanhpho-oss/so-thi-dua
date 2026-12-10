import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ApprovalUserDto, Paged } from '@sotd/shared'
import { apiFetch } from './client'

export const APPROVAL_USERS_KEY = ['approvals', 'users'] as const

/** `params` = `params` của `useTableState` (bộ lọc đã áp dụng + page + pageSize). */
export function useApprovalUsers(params: Record<string, string>) {
  return useQuery({
    queryKey: [...APPROVAL_USERS_KEY, params],
    queryFn: () =>
      apiFetch<Paged<ApprovalUserDto>>(`/approvals/users?${new URLSearchParams(params)}`),
    placeholderData: keepPreviousData
  })
}

function useDecideUser(action: 'approve' | 'reject') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<ApprovalUserDto>(`/approvals/users/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: APPROVAL_USERS_KEY })
  })
}

export const useApproveUser = () => useDecideUser('approve')
export const useRejectUser = () => useDecideUser('reject')
