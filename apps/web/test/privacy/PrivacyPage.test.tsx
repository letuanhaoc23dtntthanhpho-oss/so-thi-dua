import { http, HttpResponse } from 'msw'
import { act, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { PrivacyPage } from '../../src/pages/privacy/PrivacyPage'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

const appInfo = (body: Record<string, unknown>) =>
  server.use(http.get('*/api/v1/public/app-info', () => HttpResponse.json(body)))

const FIXED = [
  'Bảo vệ chỉ thấy họ tên, lớp và giờ đi/về — không thấy lý do xin ra ngoài.',
  'Điểm thi đua và ảnh chấm điểm được giữ từ Thứ Hai của tuần chứa ngày 1 của tháng hiện tại; dữ liệu cũ hơn tự động bị xóa.',
  'Dữ liệu ra/vào trường được giữ 12 tháng.',
  'Thông báo được giữ 3 tháng rồi tự động bị xóa.',
  'Tài khoản đã xóa được xóa hẳn sau 12 tháng.',
  'Khi bạn dùng nút Tiếp tục với Google, hệ thống chỉ nhận họ tên, địa chỉ email và mã định danh tài khoản Google của bạn để đăng nhập; hệ thống không nhận và không lưu mật khẩu Google.',
  'Phiếu đánh giá được giữ lâu dài để phục vụ xét nâng lương và thi đua, kể cả sau khi tài khoản bị xóa. Điểm và nội dung phiếu không được gửi cho Trợ lý AI.',
  'Nhà trường xử lý dữ liệu cá nhân theo quy định về bảo vệ dữ liệu cá nhân của Việt Nam.'
]

it('hiện liên hệ mặc định, đủ mục và câu bắt buộc', async () => {
  appInfo({ privacyContact: null })
  renderWithProviders(<PrivacyPage />)
  expect(screen.getByText('Liên hệ quản trị viên nhà trường')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Quyền riêng tư' })).toBeInTheDocument()
  for (const h of [
    'Chúng tôi thu thập dữ liệu gì',
    'Ai xem được dữ liệu',
    'Trợ lý AI',
    'Dữ liệu đánh giá nhân sự',
    'Dữ liệu được giữ bao lâu',
    'Tuân thủ pháp luật',
    'Liên hệ'
  ]) {
    expect(screen.getByRole('heading', { name: h })).toBeInTheDocument()
  }
  for (const s of FIXED) expect(screen.getByText(s)).toBeInTheDocument()
})

it('hiện liên hệ cấu hình', async () => {
  appInfo({ privacyContact: 'Văn phòng — 0203 000 000' })
  renderWithProviders(<PrivacyPage />)
  expect(await screen.findByText('Văn phòng — 0203 000 000')).toBeInTheDocument()
})

it('lỗi 500 vẫn hiện các mục và liên hệ mặc định', async () => {
  server.use(http.get('*/api/v1/public/app-info', () => new HttpResponse(null, { status: 500 })))
  renderWithProviders(<PrivacyPage />)
  expect(await screen.findByText('Liên hệ quản trị viên nhà trường')).toBeInTheDocument()
  expect(screen.getByText(FIXED[0]!)).toBeInTheDocument()
})

it('người đã đăng nhập mở /quyen-rieng-tu không bị chuyển hướng', async () => {
  appInfo({ privacyContact: null })
  const { router } = renderWithProviders(<div>x</div>, { me: makeMe(), route: '/__x__' })
  await act(() => router.navigate('/quyen-rieng-tu'))
  expect(await screen.findByRole('heading', { name: 'Quyền riêng tư' })).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/quyen-rieng-tu')
})
