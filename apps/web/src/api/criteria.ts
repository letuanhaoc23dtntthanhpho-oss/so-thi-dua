import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CriterionCreateInput,
  CriterionDto,
  CriterionUpdateInput,
  Paged,
  ScoringTab
} from '@sotd/shared'
import { apiFetch } from './client'

export const CRITERIA_KEY = ['criteria'] as const

export function useCriteria(tab: ScoringTab) {
  return useQuery({
    queryKey: [...CRITERIA_KEY, tab],
    queryFn: () => apiFetch<CriterionDto[]>(`/criteria?tab=${tab}`)
  })
}

/** Bảng Tiêu chí phân trang phía server (params từ useTableState). */
export function useCriteriaTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...CRITERIA_KEY, 'table', params],
    queryFn: () =>
      apiFetch<Paged<CriterionDto>>(`/criteria/list?${new URLSearchParams(params).toString()}`),
    placeholderData: keepPreviousData
  })
}

export function useCreateCriterion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CriterionCreateInput) =>
      apiFetch<CriterionDto>('/criteria', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CRITERIA_KEY })
  })
}

export function useUpdateCriterion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: CriterionUpdateInput & { id: string }) =>
      apiFetch<CriterionDto>(`/criteria/${id}`, { method: 'PATCH', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CRITERIA_KEY })
  })
}

export function useDeleteCriterion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/criteria/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CRITERIA_KEY })
  })
}
