import { useState, type MouseEvent } from 'react'
import { App, Button, Modal } from 'antd'
import { GoogleOutlined } from '@ant-design/icons'
import { isInAppBrowser, type GoogleIntent, type GuideTargetId } from '@sotd/shared'

interface GoogleButtonProps {
  intent: GoogleIntent
  next: string
  label?: string
  /** Điểm neo cho trợ lý robot (`data-guide`). */
  guide?: GuideTargetId
}

/** Chuyển trang thẳng (không fetch) tới máy chủ để bắt đầu đăng nhập Google. */
export function GoogleButton({
  intent,
  next,
  label = 'Tiếp tục với Google',
  guide
}: GoogleButtonProps) {
  const { message } = App.useApp()
  const [helpOpen, setHelpOpen] = useState(false)
  const href = `/api/v1/auth/google/start?intent=${intent}&next=${encodeURIComponent(next)}`

  const onClick = (e: MouseEvent) => {
    // Google chặn OAuth trong trình duyệt nhúng của Zalo/Facebook: hướng dẫn mở trình duyệt ngoài.
    if (isInAppBrowser(navigator.userAgent)) {
      e.preventDefault()
      setHelpOpen(true)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      void message.success('Đã sao chép liên kết')
    } catch {
      void message.error('Không sao chép được, hãy sao chép thủ công từ thanh địa chỉ')
    }
  }

  return (
    <>
      <Button
        block
        icon={<GoogleOutlined aria-hidden />}
        href={href}
        onClick={onClick}
        data-guide={guide}
      >
        {label}
      </Button>
      <Modal
        open={helpOpen}
        title="Mở bằng trình duyệt để đăng nhập Google"
        onCancel={() => setHelpOpen(false)}
        footer={[
          <Button key="copy" type="primary" onClick={() => void copy()}>
            Sao chép liên kết
          </Button>
        ]}
      >
        Google không cho đăng nhập trong trình duyệt của Zalo/Facebook. Bấm ⋯ ở góc màn hình → chọn
        Mở bằng trình duyệt (Chrome/Safari).
      </Modal>
    </>
  )
}
