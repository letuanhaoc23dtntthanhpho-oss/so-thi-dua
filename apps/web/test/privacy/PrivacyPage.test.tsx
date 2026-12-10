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
  'Chỉ ảnh chấm điểm và danh sách tiêu chí được gửi tới AI để gợi ý điểm.',
  'Kết quả của AI chỉ là gợi ý — người chấm kiểm tra trước khi lưu.',
  'Dữ liệu Ra ngoài không được gửi tới AI.',
  'Bảo vệ chỉ thấy họ tên, lớp và giờ đi/về — không thấy lý do xin ra ngoài.',
  'Điểm thi đua và ảnh chấm điểm được giữ từ Thứ Hai của tuần chứa ngày 1 của tháng hiện tại; dữ liệu cũ hơn tự động bị xóa.',
  'Dữ liệu Ra ngoài được giữ 12 tháng.',
  'Thông báo được giữ 3 tháng rồi tự động bị xóa.',
  'Tài khoản đã xóa được xóa hẳn sau 12 tháng.',
  'Nhà trường xử lý dữ liệu cá nhân theo quy định về bảo vệ dữ liệu cá nhân của Việt Nam.'
]

it('hiện nhà cung cấp AI, liên hệ mặc định, đủ mục và câu bắt buộc', async () => {
  appInfo({ aiProvider: 'claude', privacyContact: null })
  renderWithProviders(<PrivacyPage />)
  expect(await screen.findByText('Nhà cung cấp AI hiện tại: Anthropic Claude.')).toBeInTheDocument()
  expect(screen.getByText('Liên hệ quản trị viên nhà trường')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Quyền riêng tư & AI' })).toBeInTheDocument()
  for (const h of [
    'Chúng tôi thu thập dữ liệu gì',
    'AI được dùng thế nào',
    'Ai xem được dữ liệu',
    'Dữ liệu được giữ bao lâu',
    'Tuân thủ pháp luật',
    'Liên hệ'
  ]) {
    expect(screen.getByRole('heading', { name: h })).toBeInTheDocument()
  }
  for (const s of FIXED) expect(screen.getByText(s)).toBeInTheDocument()
})

it('hiện liên hệ cấu hình', async () => {
  appInfo({ aiProvider: 'fake', privacyContact: 'Văn phòng — 0203 000 000' })
  renderWithProviders(<PrivacyPage />)
  expect(await screen.findByText('Văn phòng — 0203 000 000')).toBeInTheDocument()
})

it('lỗi 500 vẫn hiện các mục và báo không tải được nhà cung cấp', async () => {
  server.use(http.get('*/api/v1/public/app-info', () => new HttpResponse(null, { status: 500 })))
  renderWithProviders(<PrivacyPage />)
  expect(await screen.findByText('Không tải được thông tin nhà cung cấp AI')).toBeInTheDocument()
  expect(screen.getByText(FIXED[0]!)).toBeInTheDocument()
})

it('người đã đăng nhập mở /quyen-rieng-tu không bị chuyển hướng', async () => {
  appInfo({ aiProvider: 'fake', privacyContact: null })
  const { router } = renderWithProviders(<div>x</div>, { me: makeMe(), route: '/__x__' })
  await act(() => router.navigate('/quyen-rieng-tu'))
  expect(await screen.findByRole('heading', { name: 'Quyền riêng tư & AI' })).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/quyen-rieng-tu')
})
