import { Spin } from 'antd'
import { Navigate, Outlet } from 'react-router'
import { useAuth } from './AuthProvider'
import { routeForUser } from './route-for-user'

export function FullPageSpin() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh' }}>
      <Spin size="large" />
    </div>
  )
}

/** Trang dành cho khách (đăng nhập/đăng ký); đã đăng nhập thì chuyển theo trạng thái. */
export function RequireGuest() {
  const { me, loading } = useAuth()
  if (loading) return <FullPageSpin />
  if (me) return <Navigate to={routeForUser(me) ?? '/'} replace />
  return <Outlet />
}

const STAGE_ROUTE = { verify: '/xac-nhan-email', pending: '/cho-duyet', app: null } as const

export function RequireStage({ stage }: { stage: keyof typeof STAGE_ROUTE }) {
  const { me, loading } = useAuth()
  if (loading) return <FullPageSpin />
  const actual = routeForUser(me)
  if (actual === STAGE_ROUTE[stage]) return <Outlet />
  return <Navigate to={actual ?? '/'} replace />
}
