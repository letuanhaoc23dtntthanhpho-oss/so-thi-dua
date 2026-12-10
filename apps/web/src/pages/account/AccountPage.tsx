import { useState } from 'react'
import {
  App as AntdApp,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Typography
} from 'antd'
import { PRIVACY_PATH, ROLE_LABEL } from '@sotd/shared'
import { Link, useNavigate } from 'react-router'
import { useDeleteAccount, useUpdatePreferences } from '../../api/account'
import { useUpdateName } from '../../api/auth'
import { useMyClassChange, useRequestClassChange } from '../../api/class-change'
import { useClasses } from '../../api/classes'
import { PushToggle } from '../../components/PushToggle'
import { ChangePasswordForm } from './ChangePasswordForm'
import { useAuth } from '../../auth/AuthProvider'
import { errorMessage } from '../../lib/errors'

function ClassChangeBlock({ currentClassId }: { currentClassId: string | null }) {
  const { message } = AntdApp.useApp()
  const { data: request } = useMyClassChange()
  const { data: classes = [] } = useClasses()
  const requestChange = useRequestClassChange()
  const [toClassId, setToClassId] = useState<string | undefined>()
  const pending = request?.status === 'PENDING'

  const onSubmit = () => {
    if (!toClassId) return
    requestChange.mutate(
      { toClassId },
      {
        onSuccess: () => {
          setToClassId(undefined)
          void message.success('Đã gửi yêu cầu đổi lớp')
        },
        onError: (err) => void message.error(errorMessage(err))
      }
    )
  }

  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        Xin đổi lớp
      </Typography.Title>
      {pending ? (
        <Tag color="processing">{`Đang chờ duyệt: ${request.toClassName}`}</Tag>
      ) : (
        <>
          {request?.status === 'REJECTED' && <Tag color="error">Yêu cầu bị từ chối</Tag>}
          <Space wrap>
            <Select
              aria-label="Lớp muốn chuyển tới"
              placeholder="Chọn lớp"
              style={{ minWidth: 160 }}
              value={toClassId}
              onChange={setToClassId}
              options={classes
                .filter((c) => c.id !== currentClassId)
                .map((c) => ({ value: c.id, label: c.name }))}
            />
            <Button
              type="primary"
              disabled={!toClassId}
              loading={requestChange.isPending}
              onClick={onSubmit}
            >
              Gửi yêu cầu
            </Button>
          </Space>
        </>
      )}
    </Space>
  )
}

export function AccountPage() {
  const { me } = useAuth()
  const { message } = AntdApp.useApp()
  const navigate = useNavigate()
  const updateName = useUpdateName()
  const updatePrefs = useUpdatePreferences()
  const deleteAccount = useDeleteAccount()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [password, setPassword] = useState('')
  if (!me) return null
  const { user, capabilities, department } = me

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

  const closeDelete = () => {
    setDeleteOpen(false)
    setPassword('')
  }

  const onDelete = async () => {
    try {
      await deleteAccount.mutateAsync({ password })
    } catch (err) {
      void message.error(errorMessage(err))
      return
    }
    closeDelete()
    void navigate('/dang-nhap', { replace: true })
    void message.success('Đã xóa tài khoản')
  }

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%', maxWidth: 480 }}>
      <div>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {user.fullName}
        </Typography.Title>
        <Space orientation="vertical" size={0}>
          <Typography.Text type="secondary">{user.email}</Typography.Text>
          <Typography.Text type="secondary">{ROLE_LABEL[user.role]}</Typography.Text>
          {user.className && (
            <Typography.Text type="secondary">{`Lớp: ${user.className}`}</Typography.Text>
          )}
          {user.role !== 'STUDENT' && (
            <Typography.Text type="secondary">{`Tổ: ${department?.name ?? 'Chưa có tổ'}`}</Typography.Text>
          )}
        </Space>
      </div>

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
        <Button htmlType="submit" loading={updateName.isPending}>
          Lưu họ tên
        </Button>
      </Form>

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

      {capabilities.requestClassChange && <ClassChangeBlock currentClassId={user.classId} />}

      <ChangePasswordForm />

      <PushToggle />

      <Button danger onClick={() => setDeleteOpen(true)}>
        Xóa tài khoản
      </Button>
      <Modal
        title="Xóa tài khoản"
        open={deleteOpen}
        okText="Xóa"
        cancelText="Hủy"
        okButtonProps={{ danger: true, disabled: password.length === 0 }}
        confirmLoading={deleteAccount.isPending}
        onOk={() => void onDelete()}
        onCancel={closeDelete}
      >
        <Typography.Paragraph>
          Tài khoản sẽ bị xóa và không đăng nhập lại được. Nhập mật khẩu để xác nhận.
        </Typography.Paragraph>
        <Input.Password
          aria-label="Mật khẩu"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Modal>
      <Link to={PRIVACY_PATH}>Quyền riêng tư &amp; AI</Link>
    </Space>
  )
}
