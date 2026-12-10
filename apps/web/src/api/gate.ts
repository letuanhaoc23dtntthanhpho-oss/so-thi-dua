import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AdHocLeaveBody, GateDto, LeaveDto } from '@sotd/shared'
import { apiFetch } from './client'

/** Nằm dưới khóa `['leave']` để mọi mutation của tab Ra ngoài cũng làm mới màn cổng. */
export const GATE_KEY = ['leave', 'gate'] as const

export const GATE_REFRESH_MS = 30_000

/** Màn cổng: tự làm mới mỗi 30 giây và khi cửa sổ lấy lại tiêu điểm. */
export function useGateList(q: string) {
  return useQuery({
    queryKey: [...GATE_KEY, q],
    queryFn: () =>
      apiFetch<GateDto>(`/leave-requests/gate${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    refetchInterval: GATE_REFRESH_MS,
    refetchOnWindowFocus: true,
    // staleTime mặc định có thể lớn: ép coi dữ liệu là cũ để focus luôn làm mới.
    staleTime: 0
  })
}

function useGateMutation<V>(fn: (v: V) => Promise<LeaveDto | { deleted: true }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leave'] })
  })
}

export const useGateOut = () =>
  useGateMutation((id: string) =>
    apiFetch<LeaveDto>(`/leave-requests/${id}/out`, { method: 'POST', body: {} })
  )

export const useGateReturn = () =>
  useGateMutation((id: string) =>
    apiFetch<LeaveDto>(`/leave-requests/${id}/return`, { method: 'POST', body: {} })
  )

export const useGateUndo = () =>
  useGateMutation((v: { id: string; step: 'out' | 'return' }) =>
    apiFetch<LeaveDto | { deleted: true }>(`/leave-requests/${v.id}/undo`, {
      method: 'POST',
      body: { step: v.step }
    })
  )

export function useGateAdHoc() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: AdHocLeaveBody) =>
      apiFetch<LeaveDto>('/leave-requests/ad-hoc', { method: 'POST', body: b }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leave'] })
  })
}
