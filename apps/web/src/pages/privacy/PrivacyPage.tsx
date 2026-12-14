import { Button, Typography } from 'antd'
import { useNavigate } from 'react-router'
import {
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

  return (
    <article>
      <Button type="link" onClick={goBack} style={{ paddingInline: 0 }}>
        Quay lại
      </Button>
      <Typography.Title level={2}>Quyền riêng tư</Typography.Title>

      <Typography.Title level={3}>Chúng tôi thu thập dữ liệu gì</Typography.Title>
      <Typography.Paragraph>
        Họ tên, email, lớp, vai trò, điểm thi đua cùng ảnh chấm điểm, đơn xin ra ngoài trường và
        thông báo mà bạn tạo hoặc được giao trong ứng dụng.
      </Typography.Paragraph>

      <Typography.Paragraph>
        Khi bạn dùng nút Tiếp tục với Google, hệ thống chỉ nhận họ tên, địa chỉ email và mã định
        danh tài khoản Google của bạn để đăng nhập; hệ thống không nhận và không lưu mật khẩu
        Google.
      </Typography.Paragraph>

      <Typography.Title level={3}>Ai xem được dữ liệu</Typography.Title>
      <Typography.Paragraph>
        Giáo viên, ban cán sự và quản lý nhà trường xem dữ liệu theo vai trò được phân quyền.
      </Typography.Paragraph>
      <Typography.Paragraph>
        Bảo vệ chỉ thấy họ tên, lớp và giờ đi/về — không thấy lý do xin ra ngoài.
      </Typography.Paragraph>

      <Typography.Title level={3}>Trợ lý AI</Typography.Title>
      <Typography.Paragraph>
        Mọi người dùng web, kể cả học sinh và khách chưa đăng nhập, đều có thể hỏi trợ lý robot.
        Không nhập thông tin cá nhân, mật khẩu hay chuyện riêng tư vào ô hỏi. Khi bạn hỏi trợ lý,
        câu hỏi của bạn (đã che email và dãy số dài như số điện thoại, số căn cước), vài câu hội
        thoại gần nhất, trang đang mở, vai trò và quyền của bạn được gửi tới Google Gemini (gói miễn
        phí) để trả lời. Hệ thống không gửi họ tên, email, điểm hay dữ liệu học sinh. Với gói miễn
        phí, Google có thể dùng nội dung câu hỏi để cải thiện sản phẩm của họ và người kiểm duyệt
        của Google có thể đọc các câu hỏi đó.
      </Typography.Paragraph>
      <Typography.Paragraph>
        Máy chủ của nhà trường không lưu nội dung câu hỏi (chỉ ghi độ dài câu hỏi); lịch sử trò
        chuyện chỉ nằm tạm trên trình duyệt của bạn đến khi đóng tab. Vì vậy, tuyệt đối đừng nhập
        thông tin cá nhân khi hỏi trợ lý.
      </Typography.Paragraph>

      <Typography.Title level={3}>Dữ liệu đánh giá nhân sự</Typography.Title>
      <Typography.Paragraph>
        Với cán bộ, giáo viên và nhân viên, hệ thống lưu phiếu đánh giá hằng tháng: họ tên, tổ, vị
        trí việc làm, các việc được giao, kết quả tự chấm, điểm do tổ và Hiệu trưởng chấm, nhận xét,
        lý do điều chỉnh và nhật ký thao tác; kết quả xếp loại quý, năm; kiến nghị và câu trả lời.
      </Typography.Paragraph>
      <Typography.Paragraph>
        Chỉ người được đánh giá, tổ trưởng, Phó hiệu trưởng phụ trách tổ và Hiệu trưởng xem được
        điểm. Kiến nghị chỉ người gửi và Hiệu trưởng đọc được. Quản trị viên chỉ cấu hình và theo
        dõi tiến độ nộp, không xem điểm.
      </Typography.Paragraph>
      <Typography.Paragraph>
        Phiếu đánh giá được giữ lâu dài để phục vụ xét nâng lương và thi đua, kể cả sau khi tài
        khoản bị xóa. Điểm và nội dung phiếu không được gửi cho Trợ lý AI.
      </Typography.Paragraph>

      <Typography.Title level={3}>Dữ liệu được giữ bao lâu</Typography.Title>
      <Typography.Paragraph>
        Điểm thi đua và ảnh chấm điểm được giữ từ Thứ Hai của tuần chứa ngày 1 của tháng hiện tại;
        dữ liệu cũ hơn tự động bị xóa.
      </Typography.Paragraph>
      <Typography.Paragraph>{`Dữ liệu ra/vào trường được giữ ${LEAVE_RETENTION_MONTHS} tháng.`}</Typography.Paragraph>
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
