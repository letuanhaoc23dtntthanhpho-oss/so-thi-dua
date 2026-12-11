import { Alert, Typography } from 'antd'
import { useAuth } from '../../auth/AuthProvider'
import { ChangePasswordForm } from './ChangePasswordForm'

export function ChangePasswordPage() {
  const { me } = useAuth()
  const noPassword = me?.user.hasPassword === false
  return (
    <div style={{ maxWidth: 480 }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        Đổi mật khẩu
      </Typography.Title>
      {noPassword ? (
        <Alert type="info" showIcon title="Tài khoản đăng nhập bằng Google, không dùng mật khẩu." />
      ) : (
        <ChangePasswordForm />
      )}
    </div>
  )
}
