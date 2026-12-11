import { Alert, App as AntdApp, Button, Form, Input, Space, Typography } from 'antd'
import { useChangePassword } from '../../api/password'
import { errorMessage } from '../../lib/errors'

interface Values {
  currentPassword: string
  newPassword: string
  confirm: string
}

export function ChangePasswordForm() {
  const { message } = AntdApp.useApp()
  const change = useChangePassword()
  const [form] = Form.useForm<Values>()

  const onFinish = (v: Values) =>
    change.mutate(
      { currentPassword: v.currentPassword, newPassword: v.newPassword },
      {
        onSuccess: () => {
          form.resetFields()
          void message.success('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.')
        }
      }
    )

  return (
    <Form<Values> form={form} name="change-password" layout="vertical" onFinish={onFinish}>
      <Space orientation="vertical" size="small" style={{ width: '100%' }}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          Đổi mật khẩu
        </Typography.Title>
        {change.isError && <Alert type="error" showIcon title={errorMessage(change.error)} />}
        <Form.Item
          label="Mật khẩu hiện tại"
          name="currentPassword"
          rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại' }]}
        >
          <Input.Password autoComplete="current-password" data-guide="account.password" />
        </Form.Item>
        <Form.Item
          label="Mật khẩu mới"
          name="newPassword"
          dependencies={['currentPassword']}
          rules={[
            { required: true, message: 'Vui lòng nhập mật khẩu mới' },
            { min: 6, message: 'Mật khẩu tối thiểu 6 ký tự' },
            { max: 72, message: 'Mật khẩu tối đa 72 ký tự' },
            ({ getFieldValue }) => ({
              validator: (_, value: string | undefined) =>
                !value || getFieldValue('currentPassword') !== value
                  ? Promise.resolve()
                  : Promise.reject(new Error('Mật khẩu mới phải khác mật khẩu hiện tại'))
            })
          ]}
        >
          <Input.Password autoComplete="new-password" />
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
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Button htmlType="submit" loading={change.isPending}>
          Đổi mật khẩu
        </Button>
      </Space>
    </Form>
  )
}
