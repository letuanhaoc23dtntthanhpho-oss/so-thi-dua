import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  TimetableCellInput,
  TimetableDto,
  TimetableSchoolDto,
  TimetableTeacherDto
} from '@sotd/shared'
import { apiFetch } from './client'

export const TIMETABLE_KEY = ['timetable'] as const

const weekQuery = (week: string) => `week=${encodeURIComponent(week)}`

/** `classId` null ⇒ lớp của chính HS (không gửi `classId`). `week` = Thứ 2 của tuần cần xem. */
export function useTimetable(classId: string | null, week: string, enabled: boolean) {
  return useQuery({
    queryKey: [...TIMETABLE_KEY, 'view', classId, week],
    queryFn: () =>
      apiFetch<TimetableDto>(
        `/timetable?${classId ? `classId=${encodeURIComponent(classId)}&` : ''}${weekQuery(week)}`
      ),
    enabled,
    refetchOnWindowFocus: false
  })
}

/** Lịch mọi lớp trong một tuần (chỉ Quản lý). */
export function useTimetableSchool(week: string, enabled: boolean) {
  return useQuery({
    queryKey: [...TIMETABLE_KEY, 'school', week],
    queryFn: () => apiFetch<TimetableSchoolDto>(`/timetable/school?${weekQuery(week)}`),
    enabled,
    refetchOnWindowFocus: false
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
    mutationFn: (v: {
      classId: string
      week: string
      baseVersion: string
      slots: TimetableCellInput[]
    }) =>
      apiFetch<TimetableDto>(`/timetable/classes/${v.classId}`, {
        method: 'PUT',
        body: { week: v.week, baseVersion: v.baseVersion, slots: v.slots }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TIMETABLE_KEY })
  })
}

export function useSaveTimetableSchool() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: {
      week: string
      baseVersion: string
      classes: { classId: string; slots: TimetableCellInput[] }[]
    }) =>
      apiFetch<TimetableSchoolDto>('/timetable/school', {
        method: 'PUT',
        body: v
      }),
    onSuccess: (dto, v) => {
      qc.setQueryData([...TIMETABLE_KEY, 'school', v.week], dto)
      void qc.invalidateQueries({ queryKey: TIMETABLE_KEY })
    }
  })
}
