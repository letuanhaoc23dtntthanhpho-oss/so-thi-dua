import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CriterionCreateInput, CriterionDto, CriterionPatchInput, Paged } from '@sotd/shared'
import { apiFetch } from './client'

export const CRITERIA_KEY = ['criteria'] as const

/** Tiêu chí kèm mức trừ của một nội dung chấm (phiếu chấm, "Xem tiêu chí"). */
export function useCategoryCriteria(categoryId: string | null | undefined) {
  return useQuery({
    queryKey: [...CRITERIA_KEY, 'by-category', categoryId],
    queryFn: () => apiFetch<CriterionDto[]>(`/scoring/categories/${categoryId}/criteria`),
    enabled: !!categoryId
  })
}

/** Bảng Tiêu chí phân trang phía server (params từ useTableState, gồm categoryId). */
export function useCriteriaTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...CRITERIA_KEY, 'table', params],
    queryFn: () =>
      apiFetch<Paged<CriterionDto>>(`/criteria/list?${new URLSearchParams(params).toString()}`),
    placeholderData: keepPreviousData
  })
}

function useCriterionMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: CRITERIA_KEY }),
        qc.invalidateQueries({ queryKey: ['scoring-config'] })
      ])
    }
  })
}

export const useCreateCriterion = () =>
  useCriterionMutation((body: CriterionCreateInput) =>
    apiFetch<CriterionDto>('/criteria', { method: 'POST', body })
  )
export const useUpdateCriterion = () =>
  useCriterionMutation(({ id, ...body }: CriterionPatchInput & { id: string }) =>
    apiFetch<CriterionDto>(`/criteria/${id}`, { method: 'PATCH', body })
  )
export const useDeleteCriterion = () =>
  useCriterionMutation((id: string) => apiFetch<void>(`/criteria/${id}`, { method: 'DELETE' }))
