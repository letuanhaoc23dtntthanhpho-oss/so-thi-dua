import { Alert, Modal, Typography } from 'antd'
import type { AdminUserDto } from '@sotd/shared'
import { useAdminResetPassword } from '../../../api/password'
import { errorMessage } from '../../../lib/errors'

/** Xác nhận → đặt lại → hiện mật khẩu tạm đúng một lần (đóng modal là mất). */
export function ResetPasswordModal({
  target,
  onClose
}: {
  target: AdminUserDto
  onClose: () => void
}) {
  const reset = useAdminResetPassword()
  const temporaryPassword = reset.data?.temporaryPassword

  if (temporaryPassword) {
    return (
      <Modal
        open
        title="Mật khẩu tạm thời"
        okText="Đóng"
        cancelButtonProps={{ style: { display: 'none' } }}
        closable={false}
        maskClosable={false}
        onOk={onClose}
        onCancel={onClose}
      >
        <Typography.Paragraph>
          <Typography.Text code copyable>
            {temporaryPassword}
          </Typography.Text>
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary">
          Mật khẩu chỉ hiện một lần. Hãy đưa cho người dùng và nhắc họ đổi mật khẩu ở trang Tài
          khoản.
        </Typography.Paragraph>
      </Modal>
    )
  }

  return (
    <Modal
      open
      title="Xác nhận"
      okText="Xác nhận"
      cancelText="Hủy"
      confirmLoading={reset.isPending}
      onOk={() => reset.mutate(target.id)}
      onCancel={onClose}
    >
      {reset.isError && (
        <Alert
          type="error"
          showIcon
          title={errorMessage(reset.error)}
          style={{ marginBottom: 12 }}
        />
      )}
      {`Đặt lại mật khẩu cho ${target.fullName}? Người này sẽ bị đăng xuất khỏi mọi thiết bị.`}
    </Modal>
  )
}
