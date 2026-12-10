import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AppealCreateInput,
  EvaluationPatchInput,
  ResultAppealDto,
  ResultDetailDto,
  ScoreListDto
} from '@sotd/shared'
import { apiFetch } from './client'

/** Khóa con của ['results'] để `appeals.ts` (invalidate ['results']) vẫn làm tươi bảng này. */
export const SCORES_KEY = ['results', 'scores'] as const

/** Bảng Chi tiết điểm phân trang phía server (`params` từ `useTableState`). */
export function useScoreTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...SCORES_KEY, 'list', params],
    queryFn: () =>
      apiFetch<ScoreListDto>(`/discipline/scores?${new URLSearchParams(params).toString()}`),
    placeholderData: keepPreviousData
  })
}

export function useScoreDetail(id: string | null) {
  return useQuery({
    queryKey: [...SCORES_KEY, 'detail', id],
    queryFn: () => apiFetch<ResultDetailDto>(`/discipline/scores/${id}`),
    enabled: id !== null
  })
}

export function useCreateAppeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: AppealCreateInput) =>
      apiFetch<ResultAppealDto>('/appeals', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SCORES_KEY })
  })
}

export function useWithdrawAppeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/appeals/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SCORES_KEY })
  })
}

export function useEditScore() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: EvaluationPatchInput & { id: string }) =>
      apiFetch<unknown>(`/evaluations/${id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['results'] })
  })
}

export function useDeleteScore() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/evaluations/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['results'] })
  })
}
