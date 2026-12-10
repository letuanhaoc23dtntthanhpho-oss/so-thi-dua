import { Navigate } from 'react-router'
import { useAuth } from '../../../auth/AuthProvider'
import { AppealsPage } from './AppealsPage'

export function AppealsRoute() {
  const { me } = useAuth()
  if (!me) return null
  if (!me.capabilities.viewAppeals) return <Navigate to="/" replace />
  return <AppealsPage />
}
