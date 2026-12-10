import { Tag } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../api/client'

interface HealthResponse {
  status: string
  db: string
}

export function HealthTag() {
  const { isError } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiFetch<HealthResponse>('/health'),
    retry: false
  })

  if (isError) {
    return <Tag color="error">Máy chủ: gián đoạn</Tag>
  }
  return null
}
