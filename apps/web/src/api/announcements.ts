import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AnnouncementCreateInput,
  AnnouncementDto,
  AnnouncementListDto,
  AnnouncementUpdateInput
} from '@sotd/shared'
import { apiFetch } from './client'

export const ANNOUNCEMENTS_KEY = ['announcements'] as const

/** `params`: bộ lọc đã áp dụng + page/pageSize (chuỗi, đã bỏ giá trị rỗng). */
export function useAnnouncements(params: Record<string, string>, enabled = true) {
  const qs = new URLSearchParams(params).toString()
  return useQuery({
    queryKey: [...ANNOUNCEMENTS_KEY, 'list', qs],
    queryFn: () => apiFetch<AnnouncementListDto>(`/announcements?${qs}`),
    enabled
  })
}

/** Đánh dấu một thông báo đã đọc; tải lại danh sách để cập nhật chữ đậm và số chưa đọc. */
export function useReadAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<unknown>(`/announcements/${id}/read`, { method: 'POST', body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY })
  })
}
/** Đánh dấu mọi thông báo đã đọc rồi tải lại danh sách. */
export function useReadAllAnnouncements() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<unknown>('/announcements/read-all', { method: 'POST', body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY })
  })
}

export function useCreateAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: Partial<AnnouncementCreateInput> & { title: string; body: string }) =>
      apiFetch<AnnouncementDto>('/announcements', { method: 'POST', body: b }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY })
  })
}

export function useUpdateAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string } & AnnouncementUpdateInput) =>
      apiFetch<AnnouncementDto>(`/announcements/${id}`, { method: 'PATCH', body: b }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY })
  })
}

export function useDeleteAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<unknown>(`/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ANNOUNCEMENTS_KEY })
  })
}
