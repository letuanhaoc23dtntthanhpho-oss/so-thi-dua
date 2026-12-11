import { lazy, Suspense, useEffect, useState } from 'react'
import { Grid } from 'antd'
import { useRef } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useAuthProviders } from '../api/auth'
import { useAuth } from '../auth/AuthProvider'
import { BOTTOM_NAV_HEIGHT } from '../layouts/layout-constants'
import { clearChat } from './chat-storage'
import { tourStore } from './tour-store'
import { RobotAvatar } from './RobotAvatar'
import { SilentBoundary } from './SilentBoundary'
import { useTour } from './useTour'

// Tải lười: chỉ tải khi mở chat / bắt đầu tour để giữ gói đầu dưới ngân sách.
export const IDLE_ROBOT_Z_INDEX = 900

const TourOverlay = lazy(() => import('./TourOverlay').then((m) => ({ default: m.TourOverlay })))
const ChatPanel = lazy(() => import('./ChatPanel').then((m) => ({ default: m.ChatPanel })))

/**
 * Route gốc của app: render mọi trang (`<Outlet />`) cùng robot trợ lý, khung chat và lớp chạy tour.
 * Robot ẩn khi máy chủ không bật trợ lý (`/auth/providers` → `assistant: false`).
 */
export function AssistantRoot() {
  const providers = useAuthProviders()
  const { me, loading } = useAuth()
  const { pathname } = useLocation()
  const screens = Grid.useBreakpoint()
  const tour = useTour()
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const enabled = providers.data?.assistant === true
  const ownerId = me?.user.id ?? 'guest'

  // Đăng xuất / đổi tài khoản: xóa chat đã lưu và dừng tour đang chạy của người trước.
  // Bỏ qua lúc đang tải /auth/me (me tạm là null) để tải lại trang không xóa chat của chính mình.
  const prevOwner = useRef<string | null>(null)
  useEffect(() => {
    if (loading) return
    if (prevOwner.current !== null && prevOwner.current !== ownerId) {
      clearChat()
      tourStore.stop()
    }
    prevOwner.current = ownerId
  }, [ownerId, loading])

  // Mở tour thì khung chat tự đóng để không che màn hình.
  useEffect(() => {
    if (tour.active) setOpen(false)
  }, [tour.active])

  return (
    <>
      <Outlet />
      {tour.active && (
        <SilentBoundary key={tour.runId}>
          <Suspense fallback={null}>
            <TourOverlay />
          </Suspense>
        </SilentBoundary>
      )}
      {enabled && !tour.active && (
        <div
          style={{
            position: 'fixed',
            right: 16,
            bottom: `calc(${screens.md ? 16 : BOTTOM_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))`,
            // Dưới Modal/Drawer của antd (1000) để không che nút ở góc phải dưới; tour thì nằm trên (2000).
            zIndex: IDLE_ROBOT_Z_INDEX
          }}
        >
          <RobotAvatar
            mode="idle"
            onClick={() => {
              setLoaded(true)
              setOpen((o) => !o)
            }}
          />
        </div>
      )}
      {enabled && loaded && (
        <SilentBoundary>
          <Suspense fallback={null}>
            <ChatPanel
              key={ownerId}
              ownerId={ownerId}
              open={open && !tour.active}
              onClose={() => setOpen(false)}
              pathname={pathname}
              loggedIn={me !== null}
            />
          </Suspense>
        </SilentBoundary>
      )}
    </>
  )
}
