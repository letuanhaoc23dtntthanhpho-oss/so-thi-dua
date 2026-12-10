import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  DisciplineTeacherDto,
  DisciplineTeacherRowDto,
  Paged,
  RedFlagStudentDto
} from '@sotd/shared'
import { apiFetch } from './client'

export const RED_FLAGS_KEY = ['staff', 'red-flags'] as const
export const DISCIPLINE_TEACHERS_KEY = ['staff', 'discipline-teachers'] as const

type RedFlagRow = Omit<RedFlagStudentDto, 'isRedFlag'>

export function useRedFlagTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...RED_FLAGS_KEY, params],
    queryFn: () =>
      apiFetch<Paged<RedFlagRow>>(
        `/admin/students/red-flags?${new URLSearchParams(params).toString()}`
      ),
    placeholderData: keepPreviousData
  })
}

/** Tìm học sinh để đặt Cờ đỏ; `q` rỗng ⇒ không gọi. */
export function useStudentSearch(q: string) {
  return useQuery({
    queryKey: ['staff', 'student-search', q],
    queryFn: () =>
      apiFetch<RedFlagStudentDto[]>(`/admin/students?${new URLSearchParams({ q }).toString()}`),
    enabled: q.length > 0
  })
}

export function useSetRedFlag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; value: boolean }) =>
      apiFetch<RedFlagStudentDto>(`/admin/students/${v.id}/red-flag`, {
        method: 'PUT',
        body: { value: v.value }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: RED_FLAGS_KEY })
  })
}

export function useDisciplineTeacherTable(params: Record<string, string>) {
  return useQuery({
    queryKey: [...DISCIPLINE_TEACHERS_KEY, params],
    queryFn: () =>
      apiFetch<Paged<DisciplineTeacherRowDto>>(
        `/admin/discipline-teachers/list?${new URLSearchParams(params).toString()}`
      ),
    placeholderData: keepPreviousData
  })
}

/** Tìm giáo viên để đặt phụ trách nề nếp; `q` rỗng ⇒ không gọi. */
export function useTeacherSearch(q: string) {
  return useQuery({
    queryKey: ['staff', 'teacher-search', q],
    queryFn: () =>
      apiFetch<DisciplineTeacherDto[]>(
        `/admin/discipline-teachers?${new URLSearchParams({ q }).toString()}`
      ),
    enabled: q.length > 0
  })
}

export function useSetDisciplineTeacher() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; value: boolean }) =>
      apiFetch<DisciplineTeacherDto>(`/admin/discipline-teachers/${v.id}`, {
        method: 'PUT',
        body: { value: v.value }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: DISCIPLINE_TEACHERS_KEY })
  })
}

export function useDepartmentOptions(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'department-options'],
    queryFn: () => apiFetch<{ id: string; name: string }[]>('/departments'),
    enabled
  })
}
