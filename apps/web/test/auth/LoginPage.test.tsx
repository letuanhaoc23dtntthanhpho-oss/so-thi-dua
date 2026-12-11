import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { AUTH_REDIRECT_ERRORS } from '@sotd/shared'
import { afterEach, expect, it, vi } from 'vitest'
import { LoginPage } from '../../src/pages/auth/LoginPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

afterEach(() => {
  vi.restoreAllMocks()
})

async function submit(code: string, message: string, status = 403) {
  setViewport(1440)
  server.use(
    http.post('*/api/v1/auth/login', () =>
      HttpResponse.json({ error: { code, message } }, { status })
    )
  )
  const { user } = renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  await user.type(screen.getByLabelText('Email'), 'an@truong.vn')
  await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau123')
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))
}

it('class_deleted hiện thông điệp máy chủ và dòng gợi ý', async () => {
  await submit('class_deleted', 'Lớp 10A1 đã bị xóa. Vui lòng liên hệ quản trị để mở lại lớp.')
  expect(
    await screen.findByText('Lớp 10A1 đã bị xóa. Vui lòng liên hệ quản trị để mở lại lớp.')
  ).toBeInTheDocument()
  expect(screen.getByText('Hãy báo quản trị mở lại lớp để tiếp tục sử dụng.')).toBeInTheDocument()
})

it('invalid_credentials không hiện dòng gợi ý', async () => {
  await submit('invalid_credentials', 'Email hoặc mật khẩu không đúng', 401)
  expect(await screen.findByText('Email hoặc mật khẩu không đúng')).toBeInTheDocument()
  expect(screen.queryByText('Hãy báo quản trị mở lại lớp để tiếp tục sử dụng.')).toBeNull()
})

it('hiện thông điệp mất phiên một lần', async () => {
  const { rememberAuthLost } = await import('../../src/lib/auth-lost')
  rememberAuthLost('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị.')
  setViewport(1440)
  const first = renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  expect(
    await screen.findByText('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị.')
  ).toBeInTheDocument()
  first.unmount()
  renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  expect(screen.queryByText('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị.')).toBeNull()
})

it('có link Quên mật khẩu? tới /quen-mat-khau', () => {
  setViewport(1440)
  renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  expect(screen.getByRole('link', { name: 'Quên mật khẩu?' })).toHaveAttribute(
    'href',
    '/quen-mat-khau'
  )
})

it('cắt khoảng trắng quanh email trước khi gửi', async () => {
  setViewport(1440)
  let body: { email?: string } = {}
  server.use(
    http.post('*/api/v1/auth/login', async ({ request }) => {
      body = (await request.json()) as { email?: string }
      return HttpResponse.json(
        { error: { code: 'invalid_credentials', message: 'Sai' } },
        { status: 401 }
      )
    })
  )
  const { user } = renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  await user.type(screen.getByLabelText('Email'), '  user@demo.local  ')
  await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau123')
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  await screen.findByText('Sai')
  expect(screen.queryByText('Email không hợp lệ')).toBeNull()
  expect(body.email).toBe('user@demo.local')
})

it('đánh dấu * các trường bắt buộc', () => {
  setViewport(1440)
  renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  expect(screen.getByText('Email').closest('label')).toHaveClass('ant-form-item-required')
  expect(screen.getByText('Mật khẩu').closest('label')).toHaveClass('ant-form-item-required')
})

const providersHandler = (google: boolean, seen?: { done: boolean }) =>
  http.get('*/api/v1/auth/providers', () => {
    if (seen) seen.done = true
    return HttpResponse.json({ google })
  })

it('hiện nút Google khi providers.google, link intent=signin', async () => {
  setViewport(1440)
  server.use(providersHandler(true))
  renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  expect(await screen.findByRole('link', { name: 'Tiếp tục với Google' })).toHaveAttribute(
    'href',
    '/api/v1/auth/google/start?intent=signin&next=%2F'
  )
})

it('ẩn nút Google khi providers.google=false', async () => {
  setViewport(1440)
  const seen = { done: false }
  server.use(providersHandler(false, seen))
  renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  await waitFor(() => expect(seen.done).toBe(true))
  await screen.findByRole('button', { name: 'Đăng nhập' })
  expect(screen.queryByRole('link', { name: 'Tiếp tục với Google' })).not.toBeInTheDocument()
})

it('?loi=google_linked_other hiện Alert đúng câu; mã lạ bị bỏ qua', async () => {
  setViewport(1440)
  server.use(providersHandler(true))
  const first = renderWithProviders(<LoginPage />, { route: '/dang-nhap?loi=google_linked_other' })
  expect(await screen.findByText(AUTH_REDIRECT_ERRORS.google_linked_other)).toBeInTheDocument()
  first.unmount()
  renderWithProviders(<LoginPage />, { route: '/dang-nhap?loi=khong_biet' })
  await screen.findByRole('button', { name: 'Đăng nhập' })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('UA Zalo: bấm nút Google mở hướng dẫn, không đổi location', async () => {
  setViewport(1440)
  server.use(providersHandler(true))
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Linux; Android 13) Zalo/1.0'
  )
  const { user, router } = renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  await user.click(await screen.findByRole('link', { name: 'Tiếp tục với Google' }))
  expect(await screen.findByText('Mở bằng trình duyệt để đăng nhập Google')).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/dang-nhap')
})

it('nút Google nằm dưới nút Đăng nhập', async () => {
  server.use(http.get('*/api/v1/auth/providers', () => HttpResponse.json({ google: true })))
  renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  const google = await screen.findByRole('link', { name: /Tiếp tục với Google/ })
  const submit = screen.getByRole('button', { name: 'Đăng nhập' })
  expect(submit.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

async function loginBody(uncheck: boolean) {
  setViewport(1440)
  let body: unknown = null
  server.use(
    http.post('*/api/v1/auth/login', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(
        { error: { code: 'invalid_credentials', message: 'x' } },
        { status: 401 }
      )
    })
  )
  const { user } = renderWithProviders(<LoginPage />, { route: '/dang-nhap' })
  const box = screen.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' })
  expect(box).toBeChecked()
  if (uncheck) await user.click(box)
  await user.type(screen.getByLabelText('Email'), 'an@truong.vn')
  await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau123')
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  await waitFor(() => expect(body).not.toBeNull())
  return body as { remember: boolean }
}

it('Ghi nhớ đăng nhập: mặc định tích, gửi remember: true', async () => {
  expect((await loginBody(false)).remember).toBe(true)
})

it('bỏ tích Ghi nhớ đăng nhập gửi remember: false', async () => {
  expect((await loginBody(true)).remember).toBe(false)
})
