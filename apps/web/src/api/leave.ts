import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  LeaveCreateBody,
  LeaveDto,
  LeaveReturnBody,
  LeaveStudentOptionDto,
  Paged
} from '@sotd/shared'
import { apiFetch } from './client'

export const LEAVE_KEY = ['leave'] as const

/** `params`: view + bộ lọc đã áp dụng + page/pageSize (chuỗi, đã bỏ giá trị rỗng). */
export function useLeaves(params: Record<string, string>, enabled = true) {
  const qs = new URLSearchParams(params).toString()
  return useQuery({
    queryKey: [...LEAVE_KEY, 'list', qs],
    queryFn: () => apiFetch<Paged<LeaveDto>>(`/leave-requests?${qs}`),
    enabled
  })
}
export function useLeaveStudents(q: string, enabled: boolean) {
  return useQuery({
    queryKey: [...LEAVE_KEY, 'students', q],
    queryFn: () =>
      apiFetch<LeaveStudentOptionDto[]>(
        `/leave-requests/students${q ? `?q=${encodeURIComponent(q)}` : ''}`
      ),
    enabled
  })
}

function useLeaveMutation<V>(fn: (v: V) => Promise<LeaveDto>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: LEAVE_KEY })
  })
}

const post = (path: string, body?: unknown) =>
  apiFetch<LeaveDto>(path, { method: 'POST', body: body ?? {} })

export const useCreateLeave = () =>
  useLeaveMutation((b: LeaveCreateBody) => post('/leave-requests', b))
export const useApproveLeave = () =>
  useLeaveMutation((v: { id: string; note?: string }) =>
    post(`/leave-requests/${v.id}/approve`, v.note ? { note: v.note } : {})
  )
export const useRejectLeave = () =>
  useLeaveMutation((v: { id: string; note: string }) =>
    post(`/leave-requests/${v.id}/reject`, { note: v.note })
  )
export const useCancelLeave = () =>
  useLeaveMutation((id: string) => post(`/leave-requests/${id}/cancel`))
export const useAcknowledgeLeave = () =>
  useLeaveMutation((id: string) => post(`/leave-requests/${id}/acknowledge`))
export const useConfirmReturn = () =>
  useLeaveMutation((v: { id: string; at?: string }) => {
    const body: LeaveReturnBody = v.at ? { at: v.at } : {}
    return post(`/leave-requests/${v.id}/return`, body)
  })
