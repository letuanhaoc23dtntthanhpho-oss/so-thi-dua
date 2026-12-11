import { useState } from 'react'
import { Alert, Button, Checkbox, Divider, Form, Input } from 'antd'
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
  remember: boolean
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
      { email: v.email.trim().toLowerCase(), password: v.password, remember: v.remember !== false },
      {
        onSuccess: (me) => {
          const route = routeForUser(me)
          const from = route === null ? intendedPath(location.state) : null
          navigate(from ?? route ?? '/', { replace: true })
        }
      }
    )

  return (
    <Form<LoginValues>
      name="login"
      layout="vertical"
      initialValues={{ remember: true }}
      onFinish={onFinish}
    >
      <AuthTitle>Thông tin đăng nhập</AuthTitle>
      {redirectError && (
        <Alert type="error" showIcon title={redirectError} style={{ marginBottom: 16 }} />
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
        <Input
          prefix={<MailOutlined />}
          autoComplete="username"
          inputMode="email"
          data-guide="auth.email"
        />
      </Form.Item>
      <Form.Item
        label="Mật khẩu"
        name="password"
        rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}
      >
        <Input.Password
          prefix={<LockOutlined />}
          autoComplete="current-password"
          data-guide="auth.password"
        />
      </Form.Item>
      <Form.Item name="remember" valuePropName="checked" style={{ marginBottom: 8 }}>
        <Checkbox data-guide="auth.remember">Ghi nhớ đăng nhập</Checkbox>
      </Form.Item>
      <div style={{ marginBottom: 16, textAlign: 'right' }}>
        <Link to="/quen-mat-khau" data-guide="auth.forgot-link">
          Quên mật khẩu?
        </Link>
      </div>
      <Button
        type="primary"
        htmlType="submit"
        block
        loading={login.isPending}
        data-guide="auth.login"
      >
        Đăng nhập
      </Button>
      {providers?.google && (
        <>
          <Divider plain>hoặc</Divider>
          <GoogleButton intent="signin" next={next} guide="auth.google" />
        </>
      )}
      <div style={{ marginTop: 16, textAlign: 'center' }}>
        Chưa có tài khoản?{' '}
        <Link to="/dang-ky" data-guide="auth.register-link">
          Đăng ký
        </Link>
      </div>
    </Form>
  )
}
