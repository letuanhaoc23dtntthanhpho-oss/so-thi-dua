import { useState } from 'react'
import { App as AntdApp, Input, Modal, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { useDeleteAccount } from '../../api/account'
import { errorMessage } from '../../lib/errors'
import { GoogleButton } from '../auth/GoogleButton'

interface DeleteAccountModalProps {
  open: boolean
  onClose: () => void
  /** Vừa xác nhận lại bằng Google (quay về từ `reauth_delete`): chỉ còn bước Xóa cuối. */
  reauthed?: boolean
}

export function DeleteAccountModal({ open, onClose, reauthed = false }: DeleteAccountModalProps) {
  const { message } = AntdApp.useApp()
  const { me } = useAuth()
  const navigate = useNavigate()
  const deleteAccount = useDeleteAccount()
  const [password, setPassword] = useState('')
  const noPassword = me?.user.hasPassword === false

  const close = () => {
    setPassword('')
    onClose()
  }

  const onDelete = async () => {
    try {
      await deleteAccount.mutateAsync(noPassword ? {} : { password })
    } catch (err) {
      void message.error(errorMessage(err))
      return
    }
    close()
    void navigate('/dang-nhap', { replace: true })
    void message.success('Đã xóa tài khoản')
  }

  // Chưa xác nhận lại bằng Google: chưa có nút Xóa, chỉ có nút Xác nhận bằng Google.
  const needGoogle = noPassword && !reauthed

  return (
    <Modal
      title="Xóa tài khoản"
      open={open}
      okText="Xóa"
      cancelText="Hủy"
      okButtonProps={{
        danger: true,
        disabled: !noPassword && password.length === 0,
        style: needGoogle ? { display: 'none' } : undefined
      }}
      confirmLoading={deleteAccount.isPending}
      onOk={() => void onDelete()}
      onCancel={close}
    >
      {noPassword ? (
        <>
          <Typography.Paragraph>
            {reauthed
              ? 'Bạn đã xác nhận bằng Google. Tài khoản sẽ bị xóa và không đăng nhập lại được. Bấm Xóa để hoàn tất.'
              : 'Tài khoản sẽ bị xóa và không đăng nhập lại được. Hãy xác nhận lại bằng Google để tiếp tục.'}
          </Typography.Paragraph>
          {needGoogle && (
            <GoogleButton
              intent="reauth_delete"
              next="/tai-khoan/thong-tin"
              label="Xác nhận bằng Google"
            />
          )}
        </>
      ) : (
        <>
          <Typography.Paragraph>
            Tài khoản sẽ bị xóa và không đăng nhập lại được. Nhập mật khẩu để xác nhận.
          </Typography.Paragraph>
          <Input.Password
            aria-label="Mật khẩu"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </>
      )}
    </Modal>
  )
}
