import { Card, Typography } from 'antd'
import { Outlet } from 'react-router'
import { APP_NAME } from '@sotd/shared'
import { OfflineBanner } from '../components/OfflineBanner'

export function AuthLayout() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        gap: 16
      }}
    >
      <Typography.Title level={2} style={{ margin: 0, textAlign: 'center', maxWidth: 440 }}>
        {APP_NAME}
      </Typography.Title>
      <Card style={{ width: '100%', maxWidth: 440 }}>
        <OfflineBanner />
        <Outlet />
      </Card>
    </div>
  )
}
