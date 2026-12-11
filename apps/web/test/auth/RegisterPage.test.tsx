import { http, HttpResponse } from 'msw'
import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PRIVACY_PATH, type SignupTicket } from '@sotd/shared'
import { server } from '../msw'
import { RegisterPage } from '../../src/pages/auth/RegisterPage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

// registerSchema yêu cầu classId là UUID.
const CLASS_ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'

let ticket: SignupTicket | null
let providers: { google: boolean }
let deleted: boolean
let providersHits = 0

const missing = () =>
  HttpResponse.json(
    { error: { code: 'signup_ticket_missing', message: 'Chưa xác minh email' } },
    { status: 404 }
  )

beforeEach(() => {
  ticket = null
  providers = { google: true }
  deleted = false
  server.use(
    http.get('*/api/v1/public/classes', () => HttpResponse.json([{ id: CLASS_ID, name: '10A1' }])),
    http.get('*/api/v1/auth/signup/ticket', () => (ticket ? HttpResponse.json(ticket) : missing())),
    http.delete('*/api/v1/auth/signup/ticket', () => {
      deleted = true
      ticket = null
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/v1/auth/providers', () => {
      providersHits++
      return HttpResponse.json(providers)
    })
  )
})

afterEach(() => {
  vi.useRealTimers()
})

type U = ReturnType<typeof renderWithProviders>['user']

const emailTicket: SignupTicket = { email: 'an@truong.vn', via: 'EMAIL', fullName: null }

it('nút Đăng ký bị khóa khi chưa xác minh email', async () => {
  renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  expect(await screen.findByRole('button', { name: 'Gửi mã' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeDisabled()
})

async function sendCode(user: U, email = 'an@truong.vn') {
  await user.type(await screen.findByLabelText('Email'), email)
  await user.click(screen.getByRole('button', { name: 'Gửi mã' }))
}

it('gửi mã: hiện ô Mã xác minh, Gửi lại mã (60s) bị khóa rồi bật lại sau 60 giây', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  server.use(
    http.post('*/api/v1/auth/signup/send-code', () => new HttpResponse(null, { status: 204 }))
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await sendCode(user)
  expect(await screen.findByLabelText('Mã xác minh')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Gửi lại mã \(\d+s\)/ })).toBeDisabled()
  await act(async () => {
    vi.advanceTimersByTime(61_000)
  })
  expect(screen.getByRole('button', { name: 'Gửi lại mã' })).toBeEnabled()
})

it('xác minh đúng: ✓ Đã xác minh, email chỉ đọc, Đăng ký bật', async () => {
  server.use(
    http.post('*/api/v1/auth/signup/send-code', () => new HttpResponse(null, { status: 204 })),
    http.post('*/api/v1/auth/signup/verify-code', () => {
      ticket = emailTicket
      return HttpResponse.json(emailTicket)
    })
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await sendCode(user)
  await user.type(await screen.findByLabelText('Mã xác minh'), '123456')
  await user.click(screen.getByRole('button', { name: 'Xác minh' }))
  expect(await screen.findByText('✓ Đã xác minh')).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toHaveAttribute('readonly')
  expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeEnabled()
})

it('xác minh sai: hiện message của máy chủ', async () => {
  server.use(
    http.post('*/api/v1/auth/signup/send-code', () => new HttpResponse(null, { status: 204 })),
    http.post('*/api/v1/auth/signup/verify-code', () =>
      HttpResponse.json(
        { error: { code: 'otp_invalid', message: 'Mã không đúng, còn 4 lần thử' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await sendCode(user)
  await user.type(await screen.findByLabelText('Mã xác minh'), '000000')
  await user.click(screen.getByRole('button', { name: 'Xác minh' }))
  expect(await screen.findByText('Mã không đúng, còn 4 lần thử')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeDisabled()
})

it('send-code 409: báo email đã đăng ký dưới ô email', async () => {
  server.use(
    http.post('*/api/v1/auth/signup/send-code', () =>
      HttpResponse.json(
        { error: { code: 'email_taken', message: 'Email này đã được đăng ký' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await sendCode(user)
  expect(await screen.findByText('Email này đã được đăng ký')).toBeInTheDocument()
  expect(screen.queryByLabelText('Mã xác minh')).not.toBeInTheDocument()
})

it('send-code 503: báo chưa gửi được mã', async () => {
  server.use(
    http.post('*/api/v1/auth/signup/send-code', () =>
      HttpResponse.json({ error: { code: 'mail_send_failed', message: 'x' } }, { status: 503 })
    )
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await sendCode(user)
  expect(
    await screen.findByText('Chưa gửi được mã, vui lòng thử lại sau ít phút')
  ).toBeInTheDocument()
})

it('Đổi email: gọi DELETE ticket, mở lại ô email, Đăng ký bị khóa', async () => {
  ticket = emailTicket
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  expect(await screen.findByText('✓ Đã xác minh')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đổi email' }))
  await waitFor(() => expect(deleted).toBe(true))
  const email = await screen.findByLabelText('Email')
  await waitFor(() => expect(email).not.toHaveAttribute('readonly'))
  expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeDisabled()
})

it('vé Google + ?moi=1: báo chưa có tài khoản, email đã xác minh, họ tên điền sẵn, không có ô Mật khẩu', async () => {
  ticket = { email: 'an@gmail.com', via: 'GOOGLE', fullName: 'Lò Văn An' }
  renderWithProviders(<RegisterPage />, { route: '/dang-ky?moi=1' })
  expect(
    await screen.findByText('Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới')
  ).toBeInTheDocument()
  expect(await screen.findByText('✓ Đã xác minh')).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toHaveValue('an@gmail.com')
  await waitFor(() => expect(screen.getByLabelText('Họ tên')).toHaveValue('Lò Văn An'))
  expect(screen.queryByLabelText('Mật khẩu')).not.toBeInTheDocument()
})

it('nút Tiếp tục với Google: hiện khi providers.google, ẩn khi false', async () => {
  const { unmount } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  const link = await screen.findByRole('link', { name: 'Tiếp tục với Google' })
  expect(link).toHaveAttribute('href', '/api/v1/auth/google/start?intent=signin&next=%2F')
  const submit = screen.getByRole('button', { name: 'Đăng ký' })
  expect(submit.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  unmount()
  providers = { google: false }
  providersHits = 0
  renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await screen.findByRole('button', { name: 'Gửi mã' })
  await waitFor(() => expect(providersHits).toBeGreaterThan(0))
  expect(screen.queryByRole('link', { name: 'Tiếp tục với Google' })).not.toBeInTheDocument()
})

it('ô Lớp chỉ hiện với Học sinh và là bắt buộc', async () => {
  ticket = emailTicket
  const { user } = renderWithProviders(<RegisterPage />)
  expect(await screen.findByLabelText('Lớp')).toBeInTheDocument()
  await screen.findByText('✓ Đã xác minh')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(await screen.findByText('Vui lòng chọn lớp')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Giáo viên'))
  expect(screen.queryByLabelText('Lớp')).not.toBeInTheDocument()
})

it('mật khẩu dưới 6 ký tự báo lỗi', async () => {
  ticket = emailTicket
  const { user } = renderWithProviders(<RegisterPage />)
  await screen.findByText('✓ Đã xác minh')
  await user.type(screen.getByLabelText('Mật khẩu'), '12345')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(await screen.findByText('Mật khẩu tối thiểu 6 ký tự')).toBeInTheDocument()
})

async function fillForm(user: U) {
  await screen.findByText('✓ Đã xác minh')
  await user.type(screen.getByLabelText('Họ tên'), 'Lò Văn An')
  await user.click(screen.getByLabelText('Lớp'))
  await user.click(await screen.findByText('10A1'))
  await user.type(screen.getByLabelText('Mật khẩu'), '123456')
}

async function fillProfile(user: U) {
  await user.click(screen.getByLabelText('Nam'))
  const dob = screen.getByLabelText('Ngày sinh')
  await user.type(dob, '05/03/2012{Enter}')
  await user.type(screen.getByLabelText('Dân tộc'), 'Thái')
  const opt = await waitFor(() => {
    const el = document.querySelector('.ant-select-item-option[title="Thái"]')
    if (!el) throw new Error('no option')
    return el
  })
  await user.click(opt)
  await user.type(screen.getByLabelText('Số CCCD / mã định danh'), '022012345678')
  await user.type(screen.getByLabelText('SĐT phụ huynh'), '0912345678')
}

it('chưa tick đồng ý: báo lỗi và không gửi request', async () => {
  ticket = emailTicket
  let called = false
  server.use(
    http.post('*/api/v1/auth/register', () => {
      called = true
      return HttpResponse.json(makeMe(), { status: 201 })
    })
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await fillForm(user)
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(
    await screen.findByText('Vui lòng đồng ý với Chính sách quyền riêng tư')
  ).toBeInTheDocument()
  expect(called).toBe(false)
})

it('link Chính sách quyền riêng tư trỏ tới trang công khai', () => {
  renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  const link = screen.getByRole('link', { name: 'Chính sách quyền riêng tư' })
  expect(link).toHaveAttribute('href', PRIVACY_PATH)
  expect(link).toHaveAttribute('target', '_blank')
})

it('HS: hiện các ô hồ sơ; thiếu hồ sơ không gửi; GV không có ô hồ sơ', async () => {
  ticket = emailTicket
  let called = false
  server.use(
    http.post('*/api/v1/auth/register', () => {
      called = true
      return HttpResponse.json(makeMe(), { status: 201 })
    })
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  expect(await screen.findByLabelText('Số CCCD / mã định danh')).toBeInTheDocument()
  expect(screen.getByLabelText('Ngày sinh')).toBeInTheDocument()
  expect(screen.getByLabelText('Dân tộc')).toBeInTheDocument()
  expect(screen.getByLabelText('SĐT phụ huynh')).toBeInTheDocument()
  await fillForm(user)
  await user.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý với/ }))
  await user.type(screen.getByLabelText('Số CCCD / mã định danh'), '12345')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(await screen.findByText('Vui lòng chọn giới tính')).toBeInTheDocument()
  expect(await screen.findByText('Số CCCD gồm đúng 12 chữ số')).toBeInTheDocument()
  expect(called).toBe(false)
  await user.click(screen.getByLabelText('Giáo viên'))
  expect(screen.queryByLabelText('Số CCCD / mã định danh')).not.toBeInTheDocument()
})

it('register lỗi signup_ticket_missing: bỏ vé trong bộ nhớ, mất huy hiệu, mở lại ô email, ẩn banner Google', async () => {
  ticket = { email: 'an@gmail.com', via: 'GOOGLE', fullName: 'Lò Văn An' }
  server.use(
    http.post('*/api/v1/auth/register', () => {
      ticket = null
      return HttpResponse.json(
        { error: { code: 'signup_ticket_missing', message: 'Vé đăng ký đã hết hạn' } },
        { status: 400 }
      )
    })
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky?moi=1' })
  await screen.findByText('Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới')
  await screen.findByText('✓ Đã xác minh')
  await user.click(screen.getByLabelText('Lớp'))
  await user.click(await screen.findByText('10A1'))
  await fillProfile(user)
  await user.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý với/ }))
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  await waitFor(() => expect(screen.queryByText('✓ Đã xác minh')).not.toBeInTheDocument())
  expect(screen.getByLabelText('Email')).not.toHaveAttribute('readonly')
  expect(
    screen.queryByText('Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới')
  ).not.toBeInTheDocument()
})

it('banner ?moi=1 ẩn khi vé bị bỏ (Đổi email)', async () => {
  ticket = { email: 'an@gmail.com', via: 'GOOGLE', fullName: null }
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky?moi=1' })
  await screen.findByText('Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới')
  await user.click(screen.getByRole('button', { name: 'Đổi email' }))
  await waitFor(() =>
    expect(
      screen.queryByText('Chưa có tài khoản với Google này — hoàn tất đăng ký bên dưới')
    ).not.toBeInTheDocument()
  )
})

it('đăng ký thành công chuyển sang /cho-duyet, gửi acceptPrivacy: true và không có email', async () => {
  ticket = emailTicket
  let body: unknown
  server.use(
    http.post('*/api/v1/auth/register', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(makeMe({ user: { status: 'PENDING' } }), { status: 201 })
    })
  )
  const { router, user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await fillForm(user)
  await fillProfile(user)
  await user.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý với/ }))
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/cho-duyet'))
  expect(body).not.toHaveProperty('email')
  expect(body).toMatchObject({
    acceptPrivacy: true,
    profile: {
      gender: 'MALE',
      dateOfBirth: '2012-03-05',
      ethnicity: 'Thái',
      nationalId: '022012345678',
      parentPhone: '0912345678'
    }
  })
})

it('đánh dấu * trường bắt buộc, SĐT học sinh không bắt buộc', async () => {
  ticket = emailTicket
  renderWithProviders(<RegisterPage />)
  await screen.findByText('✓ Đã xác minh')
  for (const t of [
    'Họ tên',
    'Lớp',
    'Email',
    'Mật khẩu',
    'SĐT phụ huynh',
    'Số CCCD / mã định danh'
  ]) {
    expect(screen.getByText(t).closest('label')).toHaveClass('ant-form-item-required')
  }
  expect(screen.getByText('SĐT học sinh (không bắt buộc)').closest('label')).not.toHaveClass(
    'ant-form-item-required'
  )
})

it('CCCD và SĐT có khoảng trắng vẫn hợp lệ', async () => {
  ticket = emailTicket
  const { user } = renderWithProviders(<RegisterPage />)
  await screen.findByText('✓ Đã xác minh')
  await user.type(screen.getByLabelText('Số CCCD / mã định danh'), '0220 1234 5678')
  await user.type(screen.getByLabelText('SĐT phụ huynh'), '0912 345 678')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  await screen.findByText('Vui lòng chọn lớp')
  expect(screen.queryByText('Số CCCD gồm đúng 12 chữ số')).toBeNull()
  expect(screen.queryByText('Số điện thoại gồm 10 chữ số, bắt đầu bằng 0')).toBeNull()
})

it('gợi ý kiểm tra thư rác sau khi gửi mã', async () => {
  server.use(
    http.post('*/api/v1/auth/signup/send-code', () => new HttpResponse(null, { status: 204 }))
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await sendCode(user)
  expect(
    await screen.findByText('Chưa nhận được thư? Xem cả mục Thư rác (Spam).')
  ).toBeInTheDocument()
})
