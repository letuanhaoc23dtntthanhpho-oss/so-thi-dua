import { http, HttpResponse } from 'msw'
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LoginPage } from '../../src/pages/auth/LoginPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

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
      return HttpResponse.json({ error: { code: 'invalid_credentials', message: 'Sai' } }, { status: 401 })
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