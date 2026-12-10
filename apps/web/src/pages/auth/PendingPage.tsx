import { App as AntdApp, Alert, Button, Collapse, Form, Input, Space, Tag, Typography } from 'antd'
import { canResubmit, ROLE_LABEL } from '@sotd/shared'
import { useResubmit, useUpdateName } from '../../api/auth'
import { useAuth } from '../../auth/AuthProvider'
import { PushToggle } from '../../components/PushToggle'
import { errorMessage } from '../../lib/errors'
import { formatCountdown, useNow } from '../../lib/use-now'

export function PendingPage() {
  const { me, logout } = useAuth()
  const { message } = AntdApp.useApp()
  const resubmit = useResubmit()
  const updateName = useUpdateName()
  const user = me?.user
  const rejected = user?.status === 'REJECTED' && !user.deletedAt
  const now = useNow(rejected)

  if (!user) return null

  const deleted = user.deletedAt !== null
  const check = canResubmit(
    {
      rejectCount: user.rejectCount,
      lastRejectedAt: user.lastRejectedAt ? new Date(user.lastRejectedAt) : null
    },
    now
  )
  const label = deleted ? 'Đã xóa' : rejected ? 'Bị từ chối' : 'Chờ duyệt'
  const color = deleted ? 'default' : rejected ? 'error' : 'processing'
  const roleLine = [ROLE_LABEL[user.role], user.className].filter(Boolean).join(' · ')

  const onResubmit = () =>
    resubmit.mutate(undefined, {
      onSuccess: () => void message.success('Đã gửi duyệt lại'),
      onError: (err) => void message.error(errorMessage(err))
    })

  const onRename = (v: { fullName: string }) =>
    updateName.mutate(
      { fullName: v.fullName.trim() },
      {
        onSuccess: () => void message.success('Đã cập nhật họ tên'),
        onError: (err) => void message.error(errorMessage(err))
      }
    )

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={4} style={{ margin: 0 }}>
          {user.fullName}
        </Typography.Title>
        <Typography.Text type="secondary">{roleLine}</Typography.Text>
      </div>
      <div>
        <Tag color={color}>{label}</Tag>
      </div>
      {deleted ? (
        <Alert
          type="warning"
          showIcon
          title="Tài khoản đã bị xóa. Vui lòng liên hệ nhà trường nếu cần khôi phục."
        />
      ) : rejected ? (
        <Alert
          type="error"
          showIcon
          title="Yêu cầu đăng ký chưa được chấp nhận. Hãy kiểm tra lại họ tên, lớp rồi gửi duyệt lại."
        />
      ) : (
        <Alert
          type="info"
          showIcon
          title="Tài khoản đang chờ giáo viên chủ nhiệm hoặc nhà trường duyệt. Bạn sẽ dùng được app ngay khi được duyệt."
        />
      )}
      {rejected && (
        <Button
          type="primary"
          block
          disabled={!check.allowed}
          loading={resubmit.isPending}
          onClick={onResubmit}
        >
          {check.allowed
            ? 'Gửi duyệt lại'
            : `Gửi duyệt lại sau ${formatCountdown((check.retryAt?.getTime() ?? 0) - now.getTime())}`}
        </Button>
      )}
      {!deleted && (
        <Collapse
          size="small"
          items={[
            {
              key: 'name',
              label: 'Sửa họ tên',
              children: (
                <Form
                  name="rename"
                  layout="vertical"
                  initialValues={{ fullName: user.fullName }}
                  onFinish={onRename}
                >
                  <Form.Item
                    label="Họ tên mới"
                    name="fullName"
                    rules={[
                      { required: true, whitespace: true, message: 'Vui lòng nhập họ tên' },
                      { max: 100, message: 'Họ tên tối đa 100 ký tự' }
                    ]}
                  >
                    <Input />
                  </Form.Item>
                  <Button htmlType="submit" loading={updateName.isPending}>
                    Lưu họ tên
                  </Button>
                </Form>
              )
            }
          ]}
        />
      )}
      {!deleted && (
        <Space orientation="vertical" size="small" style={{ width: '100%' }}>
          <Typography.Text>Bật thông báo để biết ngay khi tài khoản được duyệt.</Typography.Text>
          <PushToggle />
        </Space>
      )}
      <Button block onClick={() => void logout()}>
        Đăng xuất
      </Button>
    </Space>
  )
}
