import type { ReactNode } from 'react'
import { Grid, Typography, theme } from 'antd'
import { Outlet } from 'react-router'
import { APP_NAME } from '@sotd/shared'
import { OfflineBanner } from '../components/OfflineBanner'

/** Tiêu đề trang xác thực: in hoa, gạch chân (D-110). */
export function AuthTitle({ children }: { children: ReactNode }) {
  const { token } = theme.useToken()
  return (
    <Typography.Title
      level={4}
      style={{
        textTransform: 'uppercase',
        textDecoration: 'underline',
        textUnderlineOffset: 6,
        textAlign: 'center',
        color: token.colorText,
        margin: '0 0 20px'
      }}
    >
      {children}
    </Typography.Title>
  )
}

/** Dải sóng xanh – trắng trang trí cuối trang (đồng bộ màu chủ đạo #0369a1), không bắt sự kiện chuột. */
function BottomWaves({ height }: { height: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 160"
      preserveAspectRatio="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height,
        zIndex: 2,
        pointerEvents: 'none',
        display: 'block'
      }}
    >
      <path
        d="M0,40 C240,110 480,0 760,35 C1040,75 1240,10 1440,45 L1440,160 L0,160 Z"
        fill="#e0f2fe"
        opacity="0.9"
      />
      <path
        d="M0,85 C300,35 560,135 860,85 C1120,45 1300,105 1440,70 L1440,160 L0,160 Z"
        fill="#7cc4ef"
        opacity="0.9"
      />
      <path
        d="M0,125 C320,92 620,158 940,120 C1180,95 1330,132 1440,112 L1440,160 L0,160 Z"
        fill="#0369a1"
      />
    </svg>
  )
}

export function AuthLayout() {
  const screens = Grid.useBreakpoint()
  const mobile = !screens.md
  return (
    <div
      style={{
        minHeight: '100dvh',
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: mobile ? 'column' : 'row',
        backgroundImage: "url('/images/login-bg.jpg')",
        backgroundSize: 'cover',
        backgroundPosition: mobile ? 'center top' : 'center',
        backgroundRepeat: 'no-repeat',
        // Màu nền khi ảnh chưa tải: xanh theo màu chủ đạo (theme.ts colorPrimary).
        backgroundColor: '#0369a1'
      }}
    >
      {mobile && <div aria-hidden="true" style={{ height: '30vh', flexShrink: 0 }} />}
      <main
        style={{
          background: '#fff',
          boxSizing: 'border-box',
          // Máy tính: khung form chiếm 1/3 màn hình (tối thiểu 420px), ảnh nền phần còn lại.
          width: mobile ? '100%' : 'max(420px, 33.333vw)',
          flex: mobile ? 1 : undefined,
          flexShrink: 0,
          minHeight: mobile ? undefined : '100dvh',
          boxShadow: mobile ? '0 -2px 10px rgba(0,0,0,0.12)' : '4px 0 16px rgba(0,0,0,0.14)',
          borderRadius: mobile ? '16px 16px 0 0' : 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          position: 'relative',
          zIndex: 1,
          padding: mobile ? '24px 20px 80px' : '32px 40px 160px'
        }}
      >
        <OfflineBanner />
        <Typography.Title
          level={2}
          style={{ color: '#0369a1', fontWeight: 700, textAlign: 'center', margin: '0 0 16px' }}
        >
          {APP_NAME}
        </Typography.Title>
        <Outlet />
      </main>
      <BottomWaves height={mobile ? 64 : 150} />
    </div>
  )
}
