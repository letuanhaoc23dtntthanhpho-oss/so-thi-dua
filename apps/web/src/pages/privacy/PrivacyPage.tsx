import { Button, Typography } from 'antd'
import { useNavigate } from 'react-router'
import {
  AI_PROVIDER_LABEL,
  ANNOUNCEMENT_RETENTION_MONTHS,
  DELETED_ACCOUNT_RETENTION_MONTHS,
  LEAVE_RETENTION_MONTHS
} from '@sotd/shared'
import { useAppInfo } from '../../api/public'

const FALLBACK_CONTACT = 'Liên hệ quản trị viên nhà trường'

export function PrivacyPage() {
  const navigate = useNavigate()
  const info = useAppInfo()

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) void navigate(-1)
    else void navigate('/')
  }

  const provider = info.isPending
    ? 'Đang tải thông tin nhà cung cấp AI…'
    : info.isError
      ? 'Không tải được thông tin nhà cung cấp AI'
      : `Nhà cung cấp AI hiện tại: ${AI_PROVIDER_LABEL[info.data.aiProvider]}.`

  return (
    <article>
      <Button type="link" onClick={goBack} style={{ paddingInline: 0 }}>
        Quay lại
      </Button>
      <Typography.Title level={2}>Quyền riêng tư &amp; AI</Typography.Title>

      <Typography.Title level={3}>Chúng tôi thu thập dữ liệu gì</Typography.Title>
      <Typography.Paragraph>
        Họ tên, email, lớp, vai trò, điểm thi đua cùng ảnh chấm điểm, đơn xin ra ngoài trường và
        thông báo mà bạn tạo hoặc được giao trong ứng dụng.
      </Typography.Paragraph>

      <Typography.Title level={3}>AI được dùng thế nào</Typography.Title>
      <Typography.Paragraph>
        Chỉ ảnh chấm điểm và danh sách tiêu chí được gửi tới AI để gợi ý điểm.
      </Typography.Paragraph>
      <Typography.Paragraph>{provider}</Typography.Paragraph>
      <Typography.Paragraph>
        Kết quả của AI chỉ là gợi ý — người chấm kiểm tra trước khi lưu.
      </Typography.Paragraph>
      <Typography.Paragraph>Dữ liệu Ra ngoài không được gửi tới AI.</Typography.Paragraph>

      <Typography.Title level={3}>Ai xem được dữ liệu</Typography.Title>
      <Typography.Paragraph>
        Giáo viên, ban cán sự và quản lý nhà trường xem dữ liệu theo vai trò được phân quyền.
      </Typography.Paragraph>
      <Typography.Paragraph>
        Bảo vệ chỉ thấy họ tên, lớp và giờ đi/về — không thấy lý do xin ra ngoài.
      </Typography.Paragraph>

      <Typography.Title level={3}>Dữ liệu được giữ bao lâu</Typography.Title>
      <Typography.Paragraph>
        Điểm thi đua và ảnh chấm điểm được giữ từ Thứ Hai của tuần chứa ngày 1 của tháng hiện tại;
        dữ liệu cũ hơn tự động bị xóa.
      </Typography.Paragraph>
      <Typography.Paragraph>{`Dữ liệu Ra ngoài được giữ ${LEAVE_RETENTION_MONTHS} tháng.`}</Typography.Paragraph>
      <Typography.Paragraph>{`Thông báo được giữ ${ANNOUNCEMENT_RETENTION_MONTHS} tháng rồi tự động bị xóa.`}</Typography.Paragraph>
      <Typography.Paragraph>{`Tài khoản đã xóa được xóa hẳn sau ${DELETED_ACCOUNT_RETENTION_MONTHS} tháng.`}</Typography.Paragraph>

      <Typography.Title level={3}>Tuân thủ pháp luật</Typography.Title>
      <Typography.Paragraph>
        Nhà trường xử lý dữ liệu cá nhân theo quy định về bảo vệ dữ liệu cá nhân của Việt Nam.
      </Typography.Paragraph>

      <Typography.Title level={3}>Liên hệ</Typography.Title>
      <Typography.Paragraph>{info.data?.privacyContact ?? FALLBACK_CONTACT}</Typography.Paragraph>
    </article>
  )
}
