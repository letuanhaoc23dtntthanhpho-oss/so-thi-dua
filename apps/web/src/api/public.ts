import { useQuery } from '@tanstack/react-query'
import type { AppInfoDto } from '@sotd/shared'
import { apiFetch } from './client'

export function useAppInfo() {
  return useQuery({
    queryKey: ['public', 'app-info'],
    queryFn: () => apiFetch<AppInfoDto>('/public/app-info'),
    staleTime: 5 * 60_000
  })
}
