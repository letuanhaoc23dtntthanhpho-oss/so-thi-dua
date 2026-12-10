import { useQuery } from '@tanstack/react-query'
import type { VapidKeyDto } from '@sotd/shared'
import { apiFetch } from './client'

export const PUSH_KEY_QUERY = ['push', 'vapid-key'] as const

export function usePushKey(enabled: boolean) {
  return useQuery({
    queryKey: PUSH_KEY_QUERY,
    queryFn: () => apiFetch<VapidKeyDto>('/push/vapid-public-key'),
    enabled
  })
}
