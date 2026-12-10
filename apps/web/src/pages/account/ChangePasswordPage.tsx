import { Typography } from 'antd'
import { ChangePasswordForm } from './ChangePasswordForm'

export function ChangePasswordPage() {
  return (
    <div style={{ maxWidth: 480 }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        Đổi mật khẩu
      </Typography.Title>
      <ChangePasswordForm />
    </div>
  )
}
