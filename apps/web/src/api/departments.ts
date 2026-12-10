import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { DepartmentMemberDto, Paged, TeacherDto } from '@sotd/shared'
import { apiFetch } from './client'

export const MY_MEMBERS_KEY = ['departments', 'mine', 'members'] as const
export const TEACHERS_KEY = ['teachers'] as const

/** Thành viên Tổ của tôi (bảng); `params` = `params` của `useTableState`. */
export function useMyDepartmentMembers(params: Record<string, string>) {
  return useQuery({
    queryKey: [...MY_MEMBERS_KEY, params],
    queryFn: () =>
      apiFetch<Paged<DepartmentMemberDto> & { departmentId: string }>(
        `/departments/mine/members?${new URLSearchParams(params)}`
      ),
    placeholderData: keepPreviousData
  })
}

export function useTeachers(params: { q?: string; department?: 'none' | string }) {
  const qs = new URLSearchParams()
  if (params.q) qs.set('q', params.q)
  if (params.department) qs.set('department', params.department)
  const s = qs.toString()
  return useQuery({
    queryKey: [...TEACHERS_KEY, params],
    queryFn: () => apiFetch<TeacherDto[]>(`/teachers${s ? `?${s}` : ''}`)
  })
}

function useInvalidateDepartment() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['departments'] }),
      qc.invalidateQueries({ queryKey: TEACHERS_KEY })
    ])
}

export function useAddMember(deptId: string) {
  const invalidate = useInvalidateDepartment()
  return useMutation({
    mutationFn: (userId: string) =>
      apiFetch<void>(`/departments/${deptId}/members`, { method: 'POST', body: { userId } }),
    onSuccess: invalidate
  })
}

export function useRemoveMember(deptId: string) {
  const invalidate = useInvalidateDepartment()
  return useMutation({
    mutationFn: (userId: string) =>
      apiFetch<void>(`/departments/${deptId}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: invalidate
  })
}
