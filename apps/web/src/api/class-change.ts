import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ClassChangeDto, MyClassChangeDto, Paged } from '@sotd/shared'
import { apiFetch } from './client'

export const CLASS_CHANGES_KEY = ['approvals', 'class-changes'] as const
export const MY_CLASS_CHANGE_KEY = ['account', 'class-change'] as const

/** `params` = `params` của `useTableState` (bộ lọc đã áp dụng + page + pageSize). */
export function useClassChanges(params: Record<string, string>) {
  return useQuery({
    queryKey: [...CLASS_CHANGES_KEY, params],
    queryFn: () =>
      apiFetch<Paged<ClassChangeDto>>(`/approvals/class-changes?${new URLSearchParams(params)}`),
    placeholderData: keepPreviousData
  })
}

export function useDecideClassChange() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; action: 'approve' | 'reject' }) =>
      apiFetch<ClassChangeDto>(`/approvals/class-changes/${v.id}/${v.action}`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CLASS_CHANGES_KEY })
  })
}

export function useMyClassChange(enabled = true) {
  return useQuery({
    queryKey: MY_CLASS_CHANGE_KEY,
    enabled,
    queryFn: async () =>
      (await apiFetch<{ request: MyClassChangeDto | null }>('/account/class-change')).request
  })
}

export function useRequestClassChange() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { toClassId: string }) =>
      apiFetch<MyClassChangeDto>('/account/class-change', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: MY_CLASS_CHANGE_KEY })
  })
}
