import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { StudentProfileDto, StudentProfileInput } from '@sotd/shared'
import { apiFetch } from './client'

export const studentProfileKey = (id: string) => ['student-profile', id] as const

export function useStudentProfile(studentId: string | null) {
  return useQuery({
    queryKey: studentProfileKey(studentId ?? ''),
    queryFn: () => apiFetch<StudentProfileDto | null>(`/students/${studentId}/profile`),
    enabled: studentId !== null
  })
}

export function useSaveStudentProfile(studentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: StudentProfileInput) =>
      apiFetch<StudentProfileDto>(`/students/${studentId}/profile`, { method: 'PUT', body }),
    onSuccess: (data) => qc.setQueryData(studentProfileKey(studentId), data)
  })
}

/** Hồ sơ của chính học sinh đang đăng nhập (null nếu chưa có). */
export function useMyStudentProfile(enabled: boolean) {
  return useQuery({
    queryKey: ['student-profile', 'me'],
    queryFn: () => apiFetch<StudentProfileDto | null>('/account/profile'),
    enabled
  })
}
