import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  ClassDeleteImpactDto,
  ClassDto,
  ClassRowDto,
  ClassStudentDto,
  Paged,
  TeacherDto
} from '@sotd/shared'
import { apiFetch } from './client'

export const CLASSES_KEY = ['classes'] as const

export function useClasses(includeDeleted = false) {
  return useQuery({
    queryKey: [...CLASSES_KEY, { includeDeleted }],
    queryFn: () => apiFetch<ClassDto[]>(`/classes${includeDeleted ? '?includeDeleted=true' : ''}`)
  })
}

/** Bảng Lớp phân trang phía server (`params` từ `useTableState`). */
export function useClassTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...CLASSES_KEY, 'table', params],
    queryFn: () =>
      apiFetch<Paged<ClassRowDto>>(`/classes/list?${new URLSearchParams(params).toString()}`),
    placeholderData: keepPreviousData
  })
}

/**
 * Danh sách GV cho quản lý lớp:
 * - `all`: mọi giáo viên;
 * - `homeroomOnly`: GV đang là GVCN của lớp nào đó (ô tìm, D-100);
 * - `homeroomEligible`: GV có vai trò Giáo viên chủ nhiệm (ô GVCN của form lớp, D-105).
 */
export function useClassTeachers(
  enabled = true,
  mode: 'all' | 'homeroomOnly' | 'homeroomEligible' = 'all'
) {
  const path = {
    all: '/teachers',
    homeroomOnly: '/teachers?homeroomOnly=true',
    homeroomEligible: '/teachers?homeroomEligible=true'
  }[mode]
  return useQuery({
    queryKey: ['class-teachers', mode],
    queryFn: () => apiFetch<TeacherDto[]>(path),
    enabled
  })
}

/** HS ACTIVE của lớp để chọn lớp trưởng (Admin hoặc GVCN của lớp). */
export function useClassStudents(classId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...CLASSES_KEY, 'students', classId],
    queryFn: () => apiFetch<ClassStudentDto[]>(`/classes/${classId}/students`),
    enabled
  })
}

function useClassMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: CLASSES_KEY })
  })
}

export const useCreateClass = () =>
  useClassMutation((v: { name: string; homeroomTeacherId?: string | null }) =>
    apiFetch<ClassDto>('/classes', { method: 'POST', body: v })
  )

export const useRenameClass = () =>
  useClassMutation((v: { id: string; name: string }) =>
    apiFetch<ClassDto>(`/classes/${v.id}`, { method: 'PATCH', body: { name: v.name } })
  )

export const useSetHomeroom = () =>
  useClassMutation((v: { id: string; teacherId: string | null }) =>
    apiFetch<ClassDto>(`/classes/${v.id}/homeroom`, {
      method: 'PUT',
      body: { teacherId: v.teacherId }
    })
  )

export const useSetMonitor = () =>
  useClassMutation((v: { id: string; studentId: string | null }) =>
    apiFetch<ClassDto>(`/classes/${v.id}/monitor`, {
      method: 'PUT',
      body: { studentId: v.studentId }
    })
  )

export const useDeleteClass = () =>
  useClassMutation((id: string) => apiFetch<void>(`/classes/${id}`, { method: 'DELETE' }))

export const useRestoreClass = () =>
  useClassMutation((id: string) => apiFetch<ClassDto>(`/classes/${id}/restore`, { method: 'POST' }))

/** Gọi lệnh (không cache) khi bấm xóa. */
export function fetchClassDeleteImpact(id: string) {
  return apiFetch<ClassDeleteImpactDto>(`/classes/${id}/delete-impact`)
}
