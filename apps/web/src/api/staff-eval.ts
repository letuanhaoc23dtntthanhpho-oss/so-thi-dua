import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  DepartmentDto,
  DepartmentSaveInput,
  JobPositionDto,
  JobPositionSaveInput,
  MyStaffEvaluationDto,
  Paged,
  StaffEvalApproveInput,
  StaffEvalAssignInput,
  StaffEvalAssignmentsDto,
  StaffEvalConfigDto,
  StaffEvalProposalDecisionInput,
  StaffEvalProposalInput,
  StaffEvalReviewSaveInput,
  StaffEvalRowsDto,
  StaffEvalSelfSaveInput,
  StaffEvalSettingDto,
  StaffEvaluationDto,
  StaffMemberDto,
  StaffMemberSaveInput,
  WorkItemDto,
  WorkItemSaveInput
} from '@sotd/shared'
import { apiFetch } from './client'

export const STAFF_EVAL_KEY = ['staff-eval'] as const
const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v)
  return p.toString()
}
const JSON_OPTS = { refetchOnWindowFocus: false } as const

export function useMyEvaluation(month: string, enabled = true) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'mine', month],
    queryFn: () => apiFetch<MyStaffEvaluationDto>(`/staff-eval/mine?${qs({ month })}`),
    enabled,
    // Có ghép nháp nên làm tươi khi quay lại cửa sổ không mất dữ liệu đang nhập.
    refetchOnWindowFocus: true
  })
}

export function useEvalRows(month: string, departmentId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'rows', month, departmentId ?? ''],
    queryFn: () => apiFetch<StaffEvalRowsDto>(`/staff-eval/rows?${qs({ month, departmentId })}`),
    enabled,
    placeholderData: keepPreviousData,
    ...JSON_OPTS
  })
}

export function useEvalAssignments(
  month: string,
  departmentId: string | undefined,
  enabled = true
) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'assignments', month, departmentId ?? ''],
    queryFn: () =>
      apiFetch<StaffEvalAssignmentsDto>(`/staff-eval/assignments?${qs({ month, departmentId })}`),
    enabled,
    ...JSON_OPTS
  })
}

/** Lấy tháng trước theo yêu cầu (không lưu vào cache chung của màn). */
export const fetchAssignments = (month: string, departmentId: string | undefined) =>
  apiFetch<StaffEvalAssignmentsDto>(`/staff-eval/assignments?${qs({ month, departmentId })}`)

export function useEvaluation(id: string) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'evaluation', id],
    queryFn: () => apiFetch<StaffEvaluationDto>(`/staff-eval/evaluations/${id}`),
    refetchOnWindowFocus: true
  })
}

/** Ghi lại phiếu mới vào cache sau mỗi thao tác ghi; cache bảng/giao việc đánh dấu cũ. */
export function useAdoptEvaluation() {
  const qc = useQueryClient()
  return (dto: StaffEvaluationDto) => {
    qc.setQueryData([...STAFF_EVAL_KEY, 'evaluation', dto.id], dto)
    qc.setQueryData<MyStaffEvaluationDto>([...STAFF_EVAL_KEY, 'mine', dto.month], (old) =>
      old && old.evaluation?.id === dto.id ? { ...old, evaluation: dto } : old
    )
    void qc.invalidateQueries({ queryKey: [...STAFF_EVAL_KEY, 'rows'] })
    void qc.invalidateQueries({ queryKey: [...STAFF_EVAL_KEY, 'assignments'] })
    // Lịch sử của "Phiếu của tôi" cần số mới, nhưng không được ghi đè phiếu đang sửa.
    void qc.invalidateQueries({ queryKey: [...STAFF_EVAL_KEY, 'mine'], refetchType: 'none' })
  }
}

type Id = { id: string }

export function useEvalAction() {
  const adopt = useAdoptEvaluation()
  return useMutation({
    mutationFn: (v: {
      id: string
      path: string
      method?: 'PUT' | 'POST' | 'PATCH'
      body: unknown
    }) =>
      apiFetch<StaffEvaluationDto>(`/staff-eval/evaluations/${v.id}${v.path}`, {
        method: v.method ?? 'POST',
        body: v.body
      }),
    onSuccess: adopt
  })
}

export const selfSaveReq = (id: string, body: StaffEvalSelfSaveInput) => ({
  id,
  path: '/self',
  method: 'PUT' as const,
  body
})
export const reviewSaveReq = (
  id: string,
  stage: 'review' | 'final',
  body: StaffEvalReviewSaveInput
) => ({ id, path: `/${stage}`, method: 'PUT' as const, body })

export function useProposeTask() {
  const adopt = useAdoptEvaluation()
  return useMutation({
    mutationFn: (v: Id & { body: StaffEvalProposalInput }) =>
      apiFetch<StaffEvaluationDto>(`/staff-eval/evaluations/${v.id}/proposals`, {
        method: 'POST',
        body: v.body
      }),
    onSuccess: adopt
  })
}

export function useDecideProposal() {
  const adopt = useAdoptEvaluation()
  return useMutation({
    mutationFn: (v: Id & { taskId: string; body: StaffEvalProposalDecisionInput }) =>
      apiFetch<StaffEvaluationDto>(`/staff-eval/evaluations/${v.id}/proposals/${v.taskId}`, {
        method: 'PATCH',
        body: v.body
      }),
    onSuccess: adopt
  })
}

export function useSaveAssignments() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: StaffEvalAssignInput) =>
      apiFetch<StaffEvalAssignmentsDto>('/staff-eval/assignments', { method: 'PUT', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: STAFF_EVAL_KEY })
  })
}

export function useApprove() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: StaffEvalApproveInput) =>
      apiFetch<void>('/staff-eval/approve', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: STAFF_EVAL_KEY })
  })
}

// ---------- Cấu hình ----------

const CONFIG = [...STAFF_EVAL_KEY, 'config'] as const

export function useStaffEvalConfig(enabled = true) {
  return useQuery({
    queryKey: CONFIG,
    queryFn: () => apiFetch<StaffEvalConfigDto>('/staff-eval/config'),
    enabled,
    ...JSON_OPTS
  })
}

export function useStaffMembers(params: Record<string, string>, enabled = true) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'members', params],
    queryFn: () => apiFetch<Paged<StaffMemberDto>>(`/staff-eval/members?${qs(params)}`),
    enabled,
    placeholderData: keepPreviousData
  })
}

export function useWorkItems(positionId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'work-items', positionId ?? ''],
    queryFn: () => apiFetch<WorkItemDto[]>(`/staff-eval/work-items?${qs({ positionId })}`),
    enabled: enabled && !!positionId,
    ...JSON_OPTS
  })
}

function useConfigMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: STAFF_EVAL_KEY })
  })
}

export const useSaveMember = () =>
  useConfigMutation((v: { userId: string; body: StaffMemberSaveInput }) =>
    apiFetch<StaffMemberDto>(`/staff-eval/members/${v.userId}`, { method: 'PUT', body: v.body })
  )
export const useSaveDepartment = () =>
  useConfigMutation((v: { id?: string; body: DepartmentSaveInput }) =>
    apiFetch<DepartmentDto>(v.id ? `/staff-eval/departments/${v.id}` : '/staff-eval/departments', {
      method: v.id ? 'PATCH' : 'POST',
      body: v.body
    })
  )
export const useDeleteDepartment = () =>
  useConfigMutation((id: string) =>
    apiFetch<void>(`/staff-eval/departments/${id}`, { method: 'DELETE' })
  )
export const useSavePosition = () =>
  useConfigMutation((v: { id?: string; body: JobPositionSaveInput }) =>
    apiFetch<JobPositionDto>(v.id ? `/staff-eval/positions/${v.id}` : '/staff-eval/positions', {
      method: v.id ? 'PATCH' : 'POST',
      body: v.body
    })
  )
export const useDeletePosition = () =>
  useConfigMutation((id: string) =>
    apiFetch<void>(`/staff-eval/positions/${id}`, { method: 'DELETE' })
  )
export const useSaveWorkItem = () =>
  useConfigMutation((v: { id?: string; body: WorkItemSaveInput }) =>
    apiFetch<WorkItemDto>(v.id ? `/staff-eval/work-items/${v.id}` : '/staff-eval/work-items', {
      method: v.id ? 'PATCH' : 'POST',
      body: v.body
    })
  )
export const useDeleteWorkItem = () =>
  useConfigMutation((id: string) =>
    apiFetch<void>(`/staff-eval/work-items/${id}`, { method: 'DELETE' })
  )
export const useSaveSetting = () =>
  useConfigMutation((body: StaffEvalSettingDto) =>
    apiFetch<StaffEvalSettingDto>('/staff-eval/setting', { method: 'PUT', body })
  )

/** Danh sách vị trí cho người chọn việc từ danh mục (mọi người có quyền đánh giá). */
export function usePositions(enabled = true) {
  return useQuery({
    queryKey: [...STAFF_EVAL_KEY, 'positions'],
    queryFn: () => apiFetch<JobPositionDto[]>('/staff-eval/positions'),
    enabled,
    staleTime: 60_000,
    ...JSON_OPTS
  })
}

/** Lấy phiếu (revision mới nhất) ngay trước khi nhận/từ chối đề nghị. */
export const fetchEvaluation = (id: string) =>
  apiFetch<StaffEvaluationDto>(`/staff-eval/evaluations/${id}`)
