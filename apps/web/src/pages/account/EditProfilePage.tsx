import { App as AntdApp, Button, Form, Input, Space, Switch, Typography } from 'antd'
import { useUpdatePreferences } from '../../api/account'
import { useUpdateName } from '../../api/auth'
import { PushToggle } from '../../components/PushToggle'
import { useAuth } from '../../auth/AuthProvider'
import { errorMessage } from '../../lib/errors'

export function EditProfilePage() {
  const { me } = useAuth()
  const { message } = AntdApp.useApp()
  const updateName = useUpdateName()
  const updatePrefs = useUpdatePreferences()
  if (!me) return null
  const { user, capabilities } = me

  const onRename = (v: { fullName: string }) =>
    updateName.mutate(
      { fullName: v.fullName.trim() },
      {
        onSuccess: () => void message.success('Đã cập nhật họ tên'),
        onError: (err) => void message.error(errorMessage(err))
      }
    )

  const onToggleAutoScore = (autoScore: boolean) =>
    updatePrefs.mutate({ autoScore }, { onError: (err) => void message.error(errorMessage(err)) })

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%', maxWidth: 480 }}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        Thay đổi thông tin cá nhân
      </Typography.Title>
      <Form
        name="rename"
        layout="vertical"
        initialValues={{ fullName: user.fullName }}
        onFinish={onRename}
      >
        <Form.Item
          label="Họ tên"
          name="fullName"
          rules={[
            { required: true, whitespace: true, message: 'Vui lòng nhập họ tên' },
            { max: 100, message: 'Họ tên tối đa 100 ký tự' }
          ]}
        >
          <Input />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={updateName.isPending}>
          Lưu
        </Button>
      </Form>

      <div>
        <Typography.Title level={5} style={{ marginTop: 0 }}>
          Cài đặt
        </Typography.Title>
        <Space orientation="vertical" size="middle">
          {capabilities.score && (
            <Space>
              <Switch
                aria-label="Chấm tự động"
                checked={user.autoScore}
                loading={updatePrefs.isPending}
                onChange={onToggleAutoScore}
              />
              <Typography.Text>Chấm tự động</Typography.Text>
            </Space>
          )}
          <PushToggle />
        </Space>
      </div>
    </Space>
  )
}
