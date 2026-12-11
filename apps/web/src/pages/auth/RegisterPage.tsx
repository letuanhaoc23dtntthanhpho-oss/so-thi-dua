import { Alert, Button, Checkbox, Divider, Form, Input, Radio, Select } from 'antd'
import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { AuthTitle } from '../../layouts/AuthLayout'
import { useEffect } from 'react'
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
  role: 'STUDENT' | 'TEACHER'
  classId?: string
  password?: string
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

  useEffect(() => {
    if (ticket?.fullName && !form.getFieldValue('fullName')) {
      form.setFieldValue('fullName', ticket.fullName)
    }
  }, [ticket, form])

  const onFinish = (v: RegisterValues) => {
    if (!ticket) return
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
      ...v,
      password: needsPassword ? v.password : undefined,
      fullName: v.fullName.trim(),
      profile
    })
    if (!parsed.success) {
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
      {params.get('moi') === '1' && ticket?.via === 'GOOGLE' && (
        <Alert
          type="info"
          showIcon
          title="Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới"
          style={{ marginBottom: 16 }}
        />
      )}
      {providers?.google && !ticket && (
        <>
          <GoogleButton intent="signin" next="/" />
          <Divider plain>hoặc đăng ký bằng email</Divider>
        </>
      )}
      {register.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(register.error)}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form.Item label="Bạn là" name="role">
        <Radio.Group
          options={[
            { value: 'STUDENT', label: 'Học sinh' },
            { value: 'TEACHER', label: 'Giáo viên' }
          ]}
        />
      </Form.Item>
      <Form.Item
        label="Họ tên"
        name="fullName"
        rules={[
          { required: true, whitespace: true, message: 'Vui lòng nhập họ tên' },
          { max: 100, message: 'Họ tên tối đa 100 ký tự' }
        ]}
      >
        <Input prefix={<UserOutlined />} autoComplete="name" />
      </Form.Item>
      {role === 'STUDENT' && (
        <Form.Item
          label="Lớp"
          name="classId"
          rules={[{ required: true, message: 'Vui lòng chọn lớp' }]}
        >
          <Select
            placeholder="Chọn lớp"
            loading={classes.isPending}
            options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
      )}
      {role === 'STUDENT' && <StudentProfileFields prefix={['profile']} />}
      <EmailVerifyField ticket={ticket} />
      {needsPassword && (
        <Form.Item
          label="Mật khẩu"
          name="password"
          rules={[
            { required: true, message: 'Vui lòng nhập mật khẩu' },
            { min: 6, message: 'Mật khẩu tối thiểu 6 ký tự' },
            { max: 72, message: 'Mật khẩu tối đa 72 ký tự' }
          ]}
        >
          <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
        </Form.Item>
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
        <Checkbox>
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
        disabled={!ticket}
        loading={register.isPending}
      >
        Đăng ký
      </Button>
      <div style={{ marginTop: 16, textAlign: 'center' }}>
        Đã có tài khoản? <Link to="/dang-nhap">Đăng nhập</Link>
      </div>
    </Form>
  )
}
