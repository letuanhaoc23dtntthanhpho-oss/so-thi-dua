import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AiAnalyzeInput,
  AiAnalyzeResultDto,
  EvaluationDetailDto,
  EvaluationPatchInput,
  EvaluationHistoryRowDto,
  Paged,
  ScoringBatchInput,
  ScoringBatchResultDto,
  ScoringTab,
  ScoringTargetDto,
  UndoInput,
  UndoResultDto
} from '@sotd/shared'
import { apiFetch } from './client'

export const SCORING_KEY = ['scoring'] as const

export function useScoringTargets(tab: ScoringTab) {
  return useQuery({
    queryKey: [...SCORING_KEY, 'targets', tab],
    queryFn: () => apiFetch<ScoringTargetDto[]>(`/scoring/targets?tab=${tab}`)
  })
}

export function useAiAnalyze() {
  return useMutation({
    mutationFn: (input: AiAnalyzeInput) =>
      apiFetch<AiAnalyzeResultDto>('/scoring/ai-analyze', { method: 'POST', body: input })
  })
}

export function useSaveBatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: ScoringBatchInput) =>
      apiFetch<ScoringBatchResultDto>('/scoring/batches', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SCORING_KEY })
  })
}

export function useUndo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: UndoInput) =>
      apiFetch<UndoResultDto>('/scoring/undo', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SCORING_KEY })
  })
}

/** Lịch sử chấm của tôi, phân trang phía server (`params` từ `useTableState`). */
export function useHistory(params: Record<string, string>) {
  return useQuery({
    queryKey: [...SCORING_KEY, 'history', params],
    queryFn: () =>
      apiFetch<Paged<EvaluationHistoryRowDto>>(
        `/scoring/history?${new URLSearchParams(params).toString()}`
      ),
    placeholderData: keepPreviousData
  })
}
export function useEvaluation(id: string | null) {
  return useQuery({
    queryKey: [...SCORING_KEY, 'evaluation', id],
    queryFn: () => apiFetch<EvaluationDetailDto>(`/evaluations/${id}`),
    enabled: id !== null
  })
}

export function usePatchEvaluation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: EvaluationPatchInput & { id: string }) =>
      apiFetch<EvaluationDetailDto>(`/evaluations/${id}`, { method: 'PATCH', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SCORING_KEY })
  })
}

export function useDeleteEvaluation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/evaluations/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SCORING_KEY })
  })
}
