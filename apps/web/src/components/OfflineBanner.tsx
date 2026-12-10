import { Alert } from 'antd'
import { useOnline } from '../lib/use-online'

export const OFFLINE_MESSAGE =
  'Mất kết nối mạng — các thao tác chưa được lưu. Hãy thử lại khi có mạng.'

export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return <Alert banner type="warning" role="status" title={OFFLINE_MESSAGE} />
}
