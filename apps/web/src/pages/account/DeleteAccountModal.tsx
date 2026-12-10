import { useState } from 'react'
import { App as AntdApp, Input, Modal, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { useDeleteAccount } from '../../api/account'
import { errorMessage } from '../../lib/errors'

export function DeleteAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { message } = AntdApp.useApp()
  const navigate = useNavigate()
  const deleteAccount = useDeleteAccount()
  const [password, setPassword] = useState('')

  const close = () => {
    setPassword('')
    onClose()
  }

  const onDelete = async () => {
    try {
      await deleteAccount.mutateAsync({ password })
    } catch (err) {
      void message.error(errorMessage(err))
      return
    }
    close()
    void navigate('/dang-nhap', { replace: true })
    void message.success('Đã xóa tài khoản')
  }

  return (
    <Modal
      title="Xóa tài khoản"
      open={open}
      okText="Xóa"
      cancelText="Hủy"
      okButtonProps={{ danger: true, disabled: password.length === 0 }}
      confirmLoading={deleteAccount.isPending}
      onOk={() => void onDelete()}
      onCancel={close}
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
  )
}
