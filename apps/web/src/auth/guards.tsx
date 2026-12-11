import { Button, Result, Spin } from 'antd'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthProvider'
import { intendedPath, routeForUser } from './route-for-user'

export function FullPageSpin() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh' }}>
      <Spin size="large" />
    </div>
  )
}

/** Không tải được thông tin tài khoản (không phải mất phiên): cho thử lại thay vì đẩy ra đăng nhập. */
export function AuthErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <Result
      status="warning"
      title="Không tải được thông tin tài khoản"
      subTitle="Kiểm tra kết nối mạng rồi thử lại."
      extra={
        <Button type="primary" onClick={onRetry}>
          Thử lại
        </Button>
      }
    />
  )
}

/** Trang dành cho khách (đăng nhập/đăng ký); đã đăng nhập thì chuyển theo trạng thái. */
export function RequireGuest() {
  const { me, loading, error, retry } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpin />
  if (!me && error) return <AuthErrorScreen onRetry={retry} />
  if (me) {
    const route = routeForUser(me)
    return <Navigate to={route ?? intendedPath(location.state) ?? '/'} replace />
  }
  return <Outlet />
}

const STAGE_ROUTE = { verify: '/xac-nhan-email', pending: '/cho-duyet', app: null } as const

export function RequireStage({ stage }: { stage: keyof typeof STAGE_ROUTE }) {
  const { me, loading, error, retry } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpin />
  if (!me && error) return <AuthErrorScreen onRetry={retry} />
  const actual = routeForUser(me)
  if (actual === STAGE_ROUTE[stage]) return <Outlet />
  // Giữ địa chỉ định vào để quay lại sau khi đăng nhập.
  return (
    <Navigate
      to={actual ?? '/'}
      replace
      state={actual === '/dang-nhap' ? { from: location } : undefined}
    />
  )
}
