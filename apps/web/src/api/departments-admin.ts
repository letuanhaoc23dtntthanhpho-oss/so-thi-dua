import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { DepartmentDetailDto, DepartmentRowDto, Paged, TeacherDto } from '@sotd/shared'
import { apiFetch } from './client'

// Hook dành cho Admin (tab Danh sách > Tổ). Hook của Tổ trưởng nằm ở `departments.ts`.
export const DEPARTMENTS_KEY = ['departments'] as const
export const TEACHERS_KEY = ['teachers'] as const

export function useDepartmentList(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString()
  return useQuery({
    queryKey: [...DEPARTMENTS_KEY, 'list', params],
    queryFn: () => apiFetch<Paged<DepartmentRowDto>>(`/departments/list?${qs}`),
    placeholderData: keepPreviousData
  })
}
export function useDepartment(id: string | null) {
  return useQuery({
    queryKey: [...DEPARTMENTS_KEY, 'detail', id],
    queryFn: () => apiFetch<DepartmentDetailDto>(`/departments/${id}`),
    enabled: id !== null
  })
}

export function useAdminTeachers(params: { q?: string; department?: string }) {
  const qs = new URLSearchParams()
  if (params.q) qs.set('q', params.q)
  if (params.department) qs.set('department', params.department)
  const s = qs.toString()
  return useQuery({
    queryKey: [...TEACHERS_KEY, 'admin', params],
    queryFn: () => apiFetch<TeacherDto[]>(`/teachers${s ? `?${s}` : ''}`)
  })
}

function useInvalidating<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: DEPARTMENTS_KEY }),
        qc.invalidateQueries({ queryKey: TEACHERS_KEY })
      ])
    }
  })
}

export const useCreateDepartment = () =>
  useInvalidating((name: string) => apiFetch('/departments', { method: 'POST', body: { name } }))
export const useUpdateDepartment = () =>
  useInvalidating((v: { id: string; name: string }) =>
    apiFetch(`/departments/${v.id}`, { method: 'PATCH', body: { name: v.name } })
  )
export const useDeleteDepartment = () =>
  useInvalidating((id: string) => apiFetch(`/departments/${id}`, { method: 'DELETE' }))
export const useSetLeader = () =>
  useInvalidating((v: { id: string; userId: string | null }) =>
    apiFetch(`/departments/${v.id}/leader`, { method: 'PUT', body: { userId: v.userId } })
  )
export const useAdminAddMember = () =>
  useInvalidating((v: { id: string; userId: string }) =>
    apiFetch(`/departments/${v.id}/members`, { method: 'POST', body: { userId: v.userId } })
  )
export const useAdminRemoveMember = () =>
  useInvalidating((v: { id: string; userId: string }) =>
    apiFetch(`/departments/${v.id}/members/${v.userId}`, { method: 'DELETE' })
  )
