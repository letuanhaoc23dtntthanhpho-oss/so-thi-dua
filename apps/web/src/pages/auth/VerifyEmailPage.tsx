import { useState } from 'react'
import { AuthTitle } from '../../layouts/AuthLayout'
import { Alert, Button, Input, Space, Typography } from 'antd'
import { useLocation, useNavigate } from 'react-router'
import { ApiError, errorMessage } from '../../lib/errors'
import { useResendOtp, useVerifyEmail } from '../../api/auth'
import { useAuth } from '../../auth/AuthProvider'
import { routeForUser } from '../../auth/route-for-user'
import { stripSpaces } from '../../lib/form-normalize'
import { useNow } from '../../lib/use-now'

const RESEND_COOLDOWN_MS = 60_000

export function VerifyEmailPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const mailFailed = (location.state as { mailFailed?: boolean } | null)?.mailFailed === true
  const { me, logout } = useAuth()
  const verify = useVerifyEmail()
  const resend = useResendOtp()
  const [code, setCode] = useState('')
  const [resendUntil, setResendUntil] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [resent, setResent] = useState(false)

  const now = useNow(resendUntil !== null)
  const remaining =
    resendUntil === null ? 0 : Math.max(0, Math.ceil((resendUntil - now.getTime()) / 1000))
  const locked = remaining > 0

  const submit = (value: string) => {
    if (!/^\d{6}$/.test(value) || verify.isPending) return
    verify.mutate(
      { code: value },
      {
        onSuccess: (next) => navigate(routeForUser(next) ?? '/', { replace: true }),
        onError: () => setCode('')
      }
    )
  }

  const onResend = () => {
    setNotice(null)
    resend.mutate(undefined, {
      onSuccess: () => {
        setResendUntil(Date.now() + RESEND_COOLDOWN_MS)
        setResent(true)
        setNotice('Đã gửi lại mã xác nhận, vui lòng kiểm tra email')
      },
      onError: (err) => {
        if (err instanceof ApiError && err.code === 'otp_cooldown') {
          setResendUntil(Date.now() + RESEND_COOLDOWN_MS)
        }
      }
    })
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <AuthTitle>Xác nhận email</AuthTitle>
      {mailFailed && !resent ? (
        <Alert
          type="warning"
          showIcon
          title="Tài khoản đã được tạo nhưng chưa gửi được thư xác nhận"
          description={
            <>
              Bấm <strong>Gửi lại mã</strong> để gửi mã tới <strong>{me?.user.email}</strong>. Nếu
              vẫn lỗi, vui lòng thử lại sau ít phút.
            </>
          }
        />
      ) : (
        <Typography.Paragraph style={{ margin: 0 }}>
          Chúng tôi đã gửi mã gồm 6 chữ số tới <strong>{me?.user.email}</strong>. Mã có hiệu lực 10
          phút. Không thấy thư? Hãy xem cả mục Thư rác (Spam).
        </Typography.Paragraph>
      )}
      {verify.isError && <Alert type="error" showIcon title={errorMessage(verify.error)} />}
      {resend.isError && <Alert type="error" showIcon title={errorMessage(resend.error)} />}
      {notice && !resend.isError && <Alert type="success" showIcon title={notice} />}
      <Input.OTP
        length={6}
        autoFocus
        inputMode="numeric"
        value={code}
        disabled={verify.isPending}
        onChange={(v) => {
          setCode(v)
          submit(v)
        }}
      />
      <Space wrap>
        <Button type="primary" loading={verify.isPending} onClick={() => submit(code)}>
          Xác nhận
        </Button>
        <Button disabled={locked} loading={resend.isPending} onClick={onResend}>
          {locked ? `Gửi lại mã (${remaining}s)` : 'Gửi lại mã'}
        </Button>
        <Button type="link" onClick={() => void logout()}>
          Đăng xuất
        </Button>
      </Space>
    </Space>
  )
}
