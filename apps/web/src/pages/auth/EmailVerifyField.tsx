import { useEffect, useState } from 'react'
import { Button, Form, Input, Space, Typography } from 'antd'
import { MailOutlined } from '@ant-design/icons'
import type { SignupTicket } from '@sotd/shared'
import { useDiscardSignupTicket, useSignupSendCode, useSignupVerifyCode } from '../../api/auth'
import { ApiError, errorMessage } from '../../lib/errors'
import { stripSpaces } from '../../lib/form-normalize'

const RESEND_SEC = 60

interface Props {
  ticket: SignupTicket | null | undefined
  /** Nhãn nút gửi mã lần đầu (mặc định "Gửi mã"). */
  sendLabel?: string
}

/** Ô email + mã xác minh gửi qua thư ngay trong form đăng ký. */
export function EmailVerifyField({ ticket, sendLabel = 'Gửi mã' }: Props) {
  const form = Form.useFormInstance()
  const sendCode = useSignupSendCode()
  const verify = useSignupVerifyCode()
  const discard = useDiscardSignupTicket()
  const [codeSent, setCodeSent] = useState(false)
  const [until, setUntil] = useState(0)
  const [left, setLeft] = useState(0)
  const [emailError, setEmailError] = useState<string>()
  const [codeError, setCodeError] = useState<string>()

  useEffect(() => {
    if (until === 0) return
    const tick = () => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setLeft(s)
      if (s === 0) setUntil(0)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [until])

  useEffect(() => {
    if (ticket) form.setFieldValue('email', ticket.email)
  }, [ticket, form])

  const startCooldown = (sec: number) => setUntil(Date.now() + sec * 1000)

  const send = async () => {
    try {
      await form.validateFields(['email'])
    } catch {
      return
    }
    setEmailError(undefined)
    setCodeError(undefined)
    const email = form.getFieldValue('email') as string
    sendCode.mutate(
      { email },
      {
        onSuccess: () => {
          setCodeSent(true)
          startCooldown(RESEND_SEC)
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 429) {
            const sec = (err.details as { retryAfterSec?: number } | undefined)?.retryAfterSec
            setCodeSent(true)
            startCooldown(typeof sec === 'number' ? sec : RESEND_SEC)
            setCodeError(err.message)
          } else if (err instanceof ApiError && err.status === 503) {
            setEmailError('Chưa gửi được mã, vui lòng thử lại sau ít phút')
          } else {
            setEmailError(errorMessage(err))
          }
        }
      }
    )
  }

  const doVerify = () => {
    const code = ((form.getFieldValue('verifyCode') as string | undefined) ?? '').trim()
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Mã gồm 6 chữ số')
      return
    }
    setCodeError(undefined)
    verify.mutate(
      { email: form.getFieldValue('email') as string, code },
      { onError: (err) => setCodeError(errorMessage(err)) }
    )
  }

  const changeEmail = () => {
    setCodeSent(false)
    setUntil(0)
    setLeft(0)
    setCodeError(undefined)
    setEmailError(undefined)
    form.setFieldValue('verifyCode', undefined)
    if (ticket) discard.mutate()
  }

  const verified = !!ticket

  return (
    <>
      <Form.Item
        label="Email"
        name="email"
        normalize={stripSpaces}
        validateStatus={emailError ? 'error' : undefined}
        help={emailError}
        rules={[
          { required: true, message: 'Vui lòng nhập email' },
          { type: 'email', message: 'Email không hợp lệ' }
        ]}
      >
        <Input
          prefix={<MailOutlined />}
          autoComplete="username"
          inputMode="email"
          data-guide="register.email"
          readOnly={verified || codeSent}
          onChange={() => setEmailError(undefined)}
          suffix={
            verified ? <Typography.Text type="success">✓ Đã xác minh</Typography.Text> : undefined
          }
        />
      </Form.Item>
      {!verified && !codeSent && (
        <Button
          style={{ marginBottom: 16 }}
          data-guide="register.send-code"
          loading={sendCode.isPending}
          onClick={() => void send()}
        >
          {sendLabel}
        </Button>
      )}
      {!verified && codeSent && (
        <Form.Item
          label="Mã xác minh"
          name="verifyCode"
          validateStatus={codeError ? 'error' : undefined}
          help={codeError}
          extra="Mã gồm 6 chữ số đã gửi tới email của bạn."
        >
          <Input
            inputMode="numeric"
            data-guide="register.code"
            maxLength={6}
            autoComplete="one-time-code"
            onChange={() => setCodeError(undefined)}
            onPressEnter={(e) => {
              e.preventDefault()
              doVerify()
            }}
          />
        </Form.Item>
      )}
      {!verified && codeSent && (
        <div style={{ marginBottom: 16 }}>
          <Space wrap>
            <Button type="primary" loading={verify.isPending} onClick={doVerify}>
              Xác minh
            </Button>
            <Button disabled={left > 0} loading={sendCode.isPending} onClick={() => void send()}>
              {left > 0 ? `Gửi lại mã (${left}s)` : 'Gửi lại mã'}
            </Button>
            <Button type="link" onClick={changeEmail}>
              Đổi email
            </Button>
          </Space>
          <div>
            <Typography.Text type="secondary">
              Chưa nhận được thư? Xem cả mục Thư rác (Spam).
            </Typography.Text>
          </div>
        </div>
      )}
      {verified && (
        <div style={{ marginBottom: 16 }}>
          <Button
            type="link"
            style={{ padding: 0 }}
            loading={discard.isPending}
            onClick={changeEmail}
          >
            Đổi email
          </Button>
        </div>
      )}
    </>
  )
}
