import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TimetableCellInput, TimetableDto, TimetableTeacherDto } from '@sotd/shared'
import { apiFetch } from './client'

export const TIMETABLE_KEY = ['timetable'] as const

/** `classId` null ⇒ lớp của chính HS (không gửi `classId`). */
export function useTimetable(classId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...TIMETABLE_KEY, 'view', classId],
    queryFn: () =>
      apiFetch<TimetableDto>(
        `/timetable${classId ? `?classId=${encodeURIComponent(classId)}` : ''}`
      ),
    enabled
  })
}

/** Danh sách GV để khớp ô lịch (chỉ Quản lý). */
export function useTimetableTeachers(enabled: boolean) {
  return useQuery({
    queryKey: [...TIMETABLE_KEY, 'teachers'],
    queryFn: () => apiFetch<TimetableTeacherDto[]>('/timetable/teachers'),
    enabled,
    staleTime: 60_000
  })
}

export function useSaveTimetable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { classId: string; slots: TimetableCellInput[] }) =>
      apiFetch<TimetableDto>(`/timetable/classes/${v.classId}`, {
        method: 'PUT',
        body: { slots: v.slots }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TIMETABLE_KEY })
  })
}
