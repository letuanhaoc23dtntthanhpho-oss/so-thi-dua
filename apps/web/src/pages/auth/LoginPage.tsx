import { useState } from 'react'
import { Alert, Button, Divider, Form, Input } from 'antd'
import { LockOutlined, MailOutlined } from '@ant-design/icons'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { AUTH_REDIRECT_ERRORS } from '@sotd/shared'
import { useAuthProviders, useLogin } from '../../api/auth'
import { consumeAuthLostMessage } from '../../lib/auth-lost'
import { ApiError, errorMessage } from '../../lib/errors'
import { intendedPath, routeForUser } from '../../auth/route-for-user'
import { stripSpaces } from '../../lib/form-normalize'
import { AuthTitle } from '../../layouts/AuthLayout'
import { GoogleButton } from './GoogleButton'

interface LoginValues {
  email: string
  password: string
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const login = useLogin()
  const [lostMessage] = useState(consumeAuthLostMessage)
  const [params] = useSearchParams()
  const providers = useAuthProviders().data
  const code = params.get('loi')
  const redirectError =
    code && Object.hasOwn(AUTH_REDIRECT_ERRORS, code)
      ? AUTH_REDIRECT_ERRORS[code as keyof typeof AUTH_REDIRECT_ERRORS]
      : null
  const next = intendedPath(location.state) ?? '/'

  const onFinish = (v: LoginValues) =>
    login.mutate(
      { email: v.email.trim().toLowerCase(), password: v.password },
      {
        onSuccess: (me) => {
          const route = routeForUser(me)
          const from = route === null ? intendedPath(location.state) : null
          navigate(from ?? route ?? '/', { replace: true })
        }
      }
    )

  return (
    <Form<LoginValues> name="login" layout="vertical" onFinish={onFinish}>
      <AuthTitle>Thông tin đăng nhập</AuthTitle>
      {redirectError && (
        <Alert type="error" showIcon title={redirectError} style={{ marginBottom: 16 }} />
      )}
      {providers?.google && (
        <>
          <GoogleButton intent="signin" next={next} />
          <Divider plain>hoặc đăng nhập bằng email</Divider>
        </>
      )}
      {lostMessage && (
        <Alert type="warning" showIcon title={lostMessage} style={{ marginBottom: 16 }} />
      )}
      {login.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(login.error)}
          description={
            login.error instanceof ApiError && login.error.code === 'class_deleted'
              ? 'Hãy báo quản trị mở lại lớp để tiếp tục sử dụng.'
              : undefined
          }
          style={{ marginBottom: 16 }}
        />
      )}
      <Form.Item
        label="Email"
        name="email"
        normalize={stripSpaces}
        rules={[
          { required: true, message: 'Vui lòng nhập email' },
          { type: 'email', message: 'Email không hợp lệ' }
        ]}
      >
        <Input prefix={<MailOutlined />} autoComplete="username" inputMode="email" />
      </Form.Item>
      <Form.Item
        label="Mật khẩu"
        name="password"
        rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}
      >
        <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
      </Form.Item>
      <div style={{ marginBottom: 16, textAlign: 'right' }}>
        <Link to="/quen-mat-khau">Quên mật khẩu?</Link>
      </div>
      <Button type="primary" htmlType="submit" block loading={login.isPending}>
        Đăng nhập
      </Button>
      <div style={{ marginTop: 16, textAlign: 'center' }}>
        Chưa có tài khoản? <Link to="/dang-ky">Đăng ký</Link>
      </div>
    </Form>
  )
}
