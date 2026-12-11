import { useState } from 'react'
import { Alert, Button, Form, Input, Space, Typography } from 'antd'
import { LockOutlined, MailOutlined } from '@ant-design/icons'
import { AuthTitle } from '../../layouts/AuthLayout'
import { Link, useNavigate } from 'react-router'
import { App as AntdApp } from 'antd'
import { useForgotPassword, useResetPassword } from '../../api/password'
import { stripSpaces } from '../../lib/form-normalize'
import { errorMessage } from '../../lib/errors'
import { useNow } from '../../lib/use-now'

const RESEND_COOLDOWN_MS = 60_000

interface ResetValues {
  newPassword: string
  confirm: string
}

export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const { message } = AntdApp.useApp()
  const forgot = useForgotPassword()
  const reset = useResetPassword()
  const [email, setEmail] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState(false)
  const [resendUntil, setResendUntil] = useState<number | null>(null)

  const now = useNow(resendUntil !== null)
  const remaining =
    resendUntil === null ? 0 : Math.max(0, Math.ceil((resendUntil - now.getTime()) / 1000))

  const send = (address: string) =>
    forgot.mutate(
      { email: address },
      {
        onSuccess: () => {
          setEmail(address)
          setResendUntil(Date.now() + RESEND_COOLDOWN_MS)
        }
      }
    )

  const onReset = (v: ResetValues) => {
    if (!email) return
    if (!/^\d{6}$/.test(code)) {
      setCodeError(true)
      return
    }
    setCodeError(false)
    reset.mutate(
      { email, code, newPassword: v.newPassword },
      {
        onSuccess: () => {
          void message.success('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.')
          void navigate('/dang-nhap', { replace: true })
        }
      }
    )
  }

  if (email === null) {
    return (
      <Form<{ email: string }>
        name="forgot"
        layout="vertical"
        onFinish={(v) => send(v.email.trim().toLowerCase())}
      >
        <AuthTitle>Quên mật khẩu</AuthTitle>
        {forgot.isError && (
          <Alert
            type="error"
            showIcon
            title={errorMessage(forgot.error)}
            style={{ marginBottom: 16 }}
          />
        )}
        <Typography.Paragraph type="secondary">
          Tài khoản đăng nhập bằng Google không dùng mật khẩu — hãy bấm Tiếp tục với Google ở trang
          Đăng nhập.
        </Typography.Paragraph>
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
            data-guide="forgot.email"
          />
        </Form.Item>
        <Button
          type="primary"
          htmlType="submit"
          block
          loading={forgot.isPending}
          data-guide="forgot.send"
        >
          Gửi mã
        </Button>
        <div style={{ marginTop: 16, textAlign: 'center' }}>
          <Link to="/dang-nhap">Quay lại đăng nhập</Link>
        </div>
      </Form>
    )
  }

  return (
    <Form<ResetValues> name="reset" layout="vertical" onFinish={onReset}>
      <AuthTitle>Quên mật khẩu</AuthTitle>
      <Alert
        type="success"
        showIcon
        title="Nếu email đã đăng ký, mã đặt lại mật khẩu đã được gửi tới hộp thư. Mã có hiệu lực 10 phút."
        style={{ marginBottom: 16 }}
      />
      {reset.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(reset.error)}
          style={{ marginBottom: 16 }}
        />
      )}
      {forgot.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(forgot.error)}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form.Item
        label="Mã 6 chữ số"
        required
        validateStatus={codeError ? 'error' : undefined}
        help={codeError ? 'Mã gồm 6 chữ số' : undefined}
      >
        <Input.OTP
          length={6}
          autoFocus
          inputMode="numeric"
          value={code}
          onChange={(v) => setCode(stripSpaces(v) ?? '')}
        />
      </Form.Item>
      <Form.Item
        label="Mật khẩu mới"
        name="newPassword"
        rules={[
          { required: true, message: 'Vui lòng nhập mật khẩu mới' },
          { min: 6, message: 'Mật khẩu tối thiểu 6 ký tự' },
          { max: 72, message: 'Mật khẩu tối đa 72 ký tự' }
        ]}
      >
        <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
      </Form.Item>
      <Form.Item
        label="Nhập lại mật khẩu mới"
        name="confirm"
        dependencies={['newPassword']}
        rules={[
          { required: true, message: 'Vui lòng nhập lại mật khẩu mới' },
          ({ getFieldValue }) => ({
            validator: (_, value: string | undefined) =>
              !value || getFieldValue('newPassword') === value
                ? Promise.resolve()
                : Promise.reject(new Error('Mật khẩu nhập lại không khớp'))
          })
        ]}
      >
        <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
      </Form.Item>
      <Space orientation="vertical" size="small" style={{ width: '100%' }}>
        <Button type="primary" htmlType="submit" block loading={reset.isPending}>
          Đặt lại mật khẩu
        </Button>
        <Button
          block
          disabled={remaining > 0}
          loading={forgot.isPending}
          onClick={() => send(email)}
        >
          {remaining > 0 ? `Gửi lại mã (${remaining}s)` : 'Gửi lại mã'}
        </Button>
        <div style={{ textAlign: 'center' }}>
          <Link to="/dang-nhap">Quay lại đăng nhập</Link>
        </div>
      </Space>
    </Form>
  )
}
