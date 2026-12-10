import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CategoryCreateInput,
  CategoryPatchInput,
  Paged,
  ScoringCategoryDto,
  ScoringTargetRowDto,
  TargetCreateInput,
  TargetPatchInput
} from '@sotd/shared'
import { apiFetch } from './client'

/** Gốc query của mọi cấu hình Nội dung chấm / Đối tượng; làm mới cả nhánh sau khi ghi. */
export const SCORING_CONFIG_KEY = ['scoring-config'] as const
export const SCORING_CATEGORIES_KEY = [...SCORING_CONFIG_KEY, 'categories'] as const

const qs = (params: Record<string, string>) => new URLSearchParams(params).toString()

/** Danh sách đầy đủ (tab chấm điểm, bộ lọc). */
export function useScoringCategories() {
  return useQuery({
    queryKey: SCORING_CATEGORIES_KEY,
    queryFn: () => apiFetch<ScoringCategoryDto[]>('/scoring/categories')
  })
}

export function useCategoryTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...SCORING_CONFIG_KEY, 'category-table', params],
    queryFn: () => apiFetch<Paged<ScoringCategoryDto>>(`/scoring/categories/list?${qs(params)}`),
    placeholderData: keepPreviousData
  })
}

export function useTargetTable(params: Record<string, string>, enabled = true) {
  return useQuery({
    queryKey: [...SCORING_CONFIG_KEY, 'target-table', params],
    queryFn: () => apiFetch<Paged<ScoringTargetRowDto>>(`/scoring/targets/list?${qs(params)}`),
    placeholderData: keepPreviousData,
    enabled
  })
}

function useConfigMutation<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SCORING_CONFIG_KEY }),
        qc.invalidateQueries({ queryKey: ['criteria'] })
      ])
    }
  })
}

export const useCreateCategory = () =>
  useConfigMutation((body: CategoryCreateInput) =>
    apiFetch<ScoringCategoryDto>('/scoring/categories', { method: 'POST', body })
  )
export const useUpdateCategory = () =>
  useConfigMutation(({ id, ...body }: CategoryPatchInput & { id: string }) =>
    apiFetch<ScoringCategoryDto>(`/scoring/categories/${id}`, { method: 'PATCH', body })
  )
export const useDeleteCategory = () =>
  useConfigMutation((id: string) =>
    apiFetch<void>(`/scoring/categories/${id}`, { method: 'DELETE' })
  )

export const useCreateTarget = () =>
  useConfigMutation((body: TargetCreateInput) =>
    apiFetch<ScoringTargetRowDto>('/scoring/targets', { method: 'POST', body })
  )
export const useUpdateTarget = () =>
  useConfigMutation(({ id, ...body }: TargetPatchInput & { id: string }) =>
    apiFetch<ScoringTargetRowDto>(`/scoring/targets/${id}`, { method: 'PATCH', body })
  )
export const useDeleteTarget = () =>
  useConfigMutation((id: string) => apiFetch<void>(`/scoring/targets/${id}`, { method: 'DELETE' }))
