import { Navigate } from 'react-router'
import { useAuth } from '../../../auth/AuthProvider'
import { ScoringPage } from './ScoringPage'

export function ScoringRoute() {
  const { me } = useAuth()
  if (!me) return null
  if (!me.capabilities.score) return <Navigate to="/" replace />
  return <ScoringPage />
}
