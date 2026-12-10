import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AppealAcceptInput,
  AppealDetailDto,
  AppealDto,
  AppealRejectInput,
  Paged
} from '@sotd/shared'
import { apiFetch } from './client'
import { SCORING_KEY } from './scoring'

export const APPEALS_KEY = ['appeals'] as const
// Cùng giá trị với RESULTS_KEY của trang Kết quả; khai báo cục bộ để tránh phụ thuộc chéo giữa hai module.
const RESULTS_KEY_COMPAT = ['results'] as const

/** Bảng Xem lại phân trang phía server (`params` từ `useTableState`). */
export function useAppeals(params: Record<string, string>) {
  return useQuery({
    queryKey: [...APPEALS_KEY, 'list', params],
    queryFn: () => apiFetch<Paged<AppealDto>>(`/appeals?${new URLSearchParams(params).toString()}`),
    placeholderData: keepPreviousData
  })
}
export function useAppeal(id: string | null) {
  return useQuery({
    queryKey: [...APPEALS_KEY, 'detail', id],
    queryFn: () => apiFetch<AppealDetailDto>(`/appeals/${id}`),
    enabled: id !== null
  })
}

function useResolve<I>(action: 'accept' | 'reject') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: I & { id: string }) =>
      apiFetch<AppealDetailDto>(`/appeals/${id}/${action}`, { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: APPEALS_KEY }),
        qc.invalidateQueries({ queryKey: SCORING_KEY }),
        qc.invalidateQueries({ queryKey: RESULTS_KEY_COMPAT })
      ])
  })
}

export const useAcceptAppeal = () => useResolve<AppealAcceptInput>('accept')
export const useRejectAppeal = () => useResolve<AppealRejectInput>('reject')
