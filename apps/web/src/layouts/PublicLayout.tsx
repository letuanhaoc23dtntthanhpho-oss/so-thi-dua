import { Card, Typography } from 'antd'
import { Outlet } from 'react-router'
import { APP_NAME } from '@sotd/shared'
import { OfflineBanner } from '../components/OfflineBanner'

/** Khung cho trang công khai (khách và người đã đăng nhập đều xem được). */
export function PublicLayout() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: 16,
        gap: 16
      }}
    >
      <Typography.Title level={2} style={{ margin: 0, textAlign: 'center', maxWidth: 760 }}>
        {APP_NAME}
      </Typography.Title>
      <Card style={{ width: '100%', maxWidth: 760 }}>
        <OfflineBanner />
        <Outlet />
      </Card>
    </div>
  )
}
