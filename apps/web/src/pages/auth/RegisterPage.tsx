import { Alert, Button, Checkbox, Divider, Form, Input, Radio, Select, Steps } from 'antd'
import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { AuthTitle } from '../../layouts/AuthLayout'
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { PRIVACY_PATH, registerSchema } from '@sotd/shared'
import {
  SIGNUP_TICKET_KEY,
  useAuthProviders,
  usePublicClasses,
  useRegister,
  useSignupTicket
} from '../../api/auth'
import { EmailVerifyField } from './EmailVerifyField'
import { GoogleButton } from './GoogleButton'
import { ApiError, errorMessage } from '../../lib/errors'
import { routeForUser } from '../../auth/route-for-user'
import {
  StudentProfileFields,
  parseProfileForm,
  type ProfileFormValues
} from '../../components/profile/StudentProfileFields'

interface RegisterValues {
  fullName: string
  role: 'STUDENT' | 'TEACHER' | 'STAFF'
  classId?: string
  password?: string
  confirmPassword?: string
  acceptPrivacy?: boolean
  profile?: ProfileFormValues
}

export function RegisterPage() {
  const navigate = useNavigate()
  const [form] = Form.useForm<RegisterValues>()
  const role = Form.useWatch('role', form) ?? 'STUDENT'
  const classes = usePublicClasses()
  const register = useRegister()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const ticket = useSignupTicket().data
  const providers = useAuthProviders().data
  const needsPassword = ticket?.via !== 'GOOGLE'
  const [step, setStep] = useState(0)
  const [nextError, setNextError] = useState<string>()

  useEffect(() => {
    if (ticket?.fullName && !form.getFieldValue('fullName')) {
      form.setFieldValue('fullName', ticket.fullName)
    }
  }, [ticket, form])

  // Các ô của bước 1 "Thông tin tài khoản".
  const step1Fields = [
    'role',
    'fullName',
    ...(role === 'STUDENT' ? ['classId'] : []),
    ...(needsPassword ? ['password', 'confirmPassword'] : [])
  ]

  const goNext = async () => {
    let fieldsOk = true
    try {
      await form.validateFields(step1Fields as never[])
    } catch {
      fieldsOk = false
    }
    if (!ticket) {
      setNextError('Vui lòng xác minh email trước khi tiếp tục')
      return
    }
    setNextError(undefined)
    if (fieldsOk) setStep(1)
  }

  const onFinish = (v: RegisterValues) => {
    if (!ticket) return
    // confirmPassword chỉ ở client, không gửi lên API.
    const values: RegisterValues = { ...v }
    delete values.confirmPassword
    let profile
    if (v.role === 'STUDENT') {
      const p = parseProfileForm(v.profile ?? {})
      if (!p.ok) {
        form.setFields(p.errors.map((e) => ({ name: ['profile', e.name], errors: [e.message] })))
        return
      }
      profile = p.data
    }
    const parsed = registerSchema.safeParse({
      ...values,
      password: needsPassword ? v.password : undefined,
      fullName: v.fullName.trim(),
      profile
    })
    if (!parsed.success) {
      if (parsed.error.issues.some((i) => step1Fields.includes(String(i.path[0])))) setStep(0)
      form.setFields(
        parsed.error.issues.map((i) => ({
          name: i.path as never,
          errors: [i.message]
        }))
      )
      return
    }
    register.mutate(
      { ...parsed.data, acceptPrivacy: true },
      {
        onSuccess: (me) => navigate(routeForUser(me) ?? '/', { replace: true }),
        onError: (err) => {
          // Vé hết hạn/đã dùng: bỏ vé trong bộ nhớ để người dùng xác minh lại.
          if (err instanceof ApiError && err.code === 'signup_ticket_missing') {
            qc.setQueryData(SIGNUP_TICKET_KEY, null)
            setStep(0)
          }
        }
      }
    )
  }

  return (
    <Form<RegisterValues>
      form={form}
      name="register"
      layout="vertical"
      initialValues={{ role: 'STUDENT' }}
      onFinish={onFinish}
    >
      <AuthTitle>Đăng ký tài khoản</AuthTitle>
      <Steps
        size="small"
        current={step}
        style={{ marginBottom: 20 }}
        items={[{ title: 'Thông tin tài khoản' }, { title: 'Thông tin cá nhân' }]}
      />
      {params.get('moi') === '1' && ticket?.via === 'GOOGLE' && (
        <Alert
          type="info"
          showIcon
          title="Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới"
          style={{ marginBottom: 16 }}
        />
      )}
      {register.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(register.error)}
          style={{ marginBottom: 16 }}
        />
      )}
      <div
        hidden={step !== 0}
        // Enter ở bước 1 = "Tiếp theo" (không để antd kiểm tra cả các trường ẩn của bước 2).
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.defaultPrevented) return
          if (!(e.target instanceof HTMLInputElement)) return
          // Enter trong ô chọn Lớp là để chọn lớp, không phải sang bước sau.
          if (e.target.closest('.ant-select')) return
          e.preventDefault()
          void goNext()
        }}
      >
        <Form.Item label="Bạn là" name="role">
          <Radio.Group
            data-guide="register.role"
            options={[
              { value: 'STUDENT', label: 'Học sinh' },
              { value: 'TEACHER', label: 'Giáo viên' },
              { value: 'STAFF', label: 'Nhân viên' }
            ]}
          />
        </Form.Item>
        <Form.Item
          label="Họ và tên"
          name="fullName"
          rules={[
            { required: true, whitespace: true, message: 'Vui lòng nhập họ và tên' },
            { max: 100, message: 'Họ và tên tối đa 100 ký tự' }
          ]}
        >
          <Input prefix={<UserOutlined />} autoComplete="name" data-guide="register.fullname" />
        </Form.Item>
        {role === 'STUDENT' && (
          <Form.Item
            label="Lớp"
            name="classId"
            rules={[{ required: true, message: 'Vui lòng chọn lớp' }]}
          >
            <Select
              data-guide="register.class"
              placeholder="Chọn lớp"
              loading={classes.isPending}
              options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
        )}
        <EmailVerifyField ticket={ticket} sendLabel="Gửi mã xác minh" />
        {needsPassword && (
          <>
            <Form.Item
              label="Mật khẩu"
              name="password"
              rules={[
                { required: true, message: 'Vui lòng nhập mật khẩu' },
                { min: 6, message: 'Mật khẩu tối thiểu 6 ký tự' },
                { max: 72, message: 'Mật khẩu tối đa 72 ký tự' }
              ]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                autoComplete="new-password"
                data-guide="register.password"
              />
            </Form.Item>
            <Form.Item
              label="Xác nhận lại mật khẩu"
              name="confirmPassword"
              dependencies={['password']}
              rules={[
                { required: true, message: 'Vui lòng nhập lại mật khẩu' },
                ({ getFieldValue }) => ({
                  validator: (_, v: string | undefined) =>
                    !v || getFieldValue('password') === v
                      ? Promise.resolve()
                      : Promise.reject(new Error('Mật khẩu nhập lại không khớp'))
                })
              ]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                autoComplete="new-password"
                data-guide="register.confirm"
              />
            </Form.Item>
          </>
        )}
        {nextError && !ticket && (
          <Alert type="warning" showIcon title={nextError} style={{ marginBottom: 16 }} />
        )}
        <Button type="primary" block onClick={() => void goNext()} data-guide="register.next">
          Tiếp theo
        </Button>
        {providers?.google && !ticket && (
          <>
            <Divider plain>hoặc</Divider>
            <GoogleButton intent="signin" next="/" />
          </>
        )}
      </div>
      <div hidden={step !== 1}>
        {role === 'STUDENT' ? (
          <StudentProfileFields prefix={['profile']} />
        ) : (
          <Alert
            type="info"
            showIcon
            title={`${role === 'STAFF' ? 'Nhân viên' : 'Giáo viên'} không cần khai thêm thông tin cá nhân.`}
            style={{ marginBottom: 16 }}
          />
        )}
        <Form.Item
          name="acceptPrivacy"
          valuePropName="checked"
          rules={[
            {
              required: true,
              validator: (_, v: boolean | undefined) =>
                v
                  ? Promise.resolve()
                  : Promise.reject(new Error('Vui lòng đồng ý với Chính sách quyền riêng tư'))
            }
          ]}
        >
          <Checkbox data-guide="register.accept">
            Tôi đã đọc và đồng ý với{' '}
            <Link to={PRIVACY_PATH} target="_blank">
              Chính sách quyền riêng tư
            </Link>
          </Checkbox>
        </Form.Item>
        <Button
          type="primary"
          htmlType="submit"
          block
          data-guide="register.submit"
          disabled={!ticket}
          loading={register.isPending}
        >
          Đăng ký
        </Button>
        <Button block style={{ marginTop: 8 }} onClick={() => setStep(0)}>
          Quay lại
        </Button>
      </div>
      <div style={{ marginTop: 16, textAlign: 'center' }}>
        Đã có tài khoản? <Link to="/dang-nhap">Đăng nhập</Link>
      </div>
    </Form>
  )
}
