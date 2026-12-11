import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ForgotPasswordPage } from '../../src/pages/auth/ForgotPasswordPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'

afterEach(() => vi.useRealTimers())

const noContent = () => new HttpResponse(null, { status: 204 })

async function sendCode(user: ReturnType<typeof renderWithProviders>['user']) {
  await user.type(screen.getByLabelText('Email'), 'an@truong.vn')
  await user.click(screen.getByRole('button', { name: 'Gửi mã' }))
  await screen.findByText(/Nếu email đã đăng ký, mã đặt lại mật khẩu đã được gửi/)
}

it('gửi mã rồi đặt mật khẩu mới, về trang đăng nhập', async () => {
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/auth/password/forgot', async ({ request }) => {
      bodies.push(await request.json())
      return noContent()
    }),
    http.post('*/api/v1/auth/password/reset', async ({ request }) => {
      bodies.push(await request.json())
      return noContent()
    })
  )
  const { user, router } = renderWithProviders(<ForgotPasswordPage />, { route: '/quen-mat-khau' })
  await sendCode(user)
  expect(bodies[0]).toEqual({ email: 'an@truong.vn' })
  expect(screen.getByText(/Mã có hiệu lực 10 phút/)).toBeInTheDocument()

  await user.keyboard('123456')
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'moi12345')
  await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'moi12345')
  await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }))
  await screen.findByText('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.')
  expect(bodies[1]).toEqual({ email: 'an@truong.vn', code: '123456', newPassword: 'moi12345' })
  await waitFor(() => expect(router.state.location.pathname).toBe('/dang-nhap'))
})

it('lỗi mã hiện thông điệp máy chủ', async () => {
  server.use(
    http.post('*/api/v1/auth/password/forgot', noContent),
    http.post('*/api/v1/auth/password/reset', () =>
      HttpResponse.json(
        { error: { code: 'otp_invalid', message: 'Mã xác nhận không đúng' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<ForgotPasswordPage />, { route: '/quen-mat-khau' })
  await sendCode(user)
  await user.keyboard('123456')
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'moi12345')
  await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'moi12345')
  await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }))
  expect(await screen.findByText('Mã xác nhận không đúng')).toBeInTheDocument()
})

it('nhập lại khác nhau báo lỗi và không gọi API', async () => {
  let resetCalls = 0
  server.use(
    http.post('*/api/v1/auth/password/forgot', noContent),
    http.post('*/api/v1/auth/password/reset', () => {
      resetCalls++
      return noContent()
    })
  )
  const { user } = renderWithProviders(<ForgotPasswordPage />, { route: '/quen-mat-khau' })
  await sendCode(user)
  await user.keyboard('123456')
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'moi12345')
  await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'khac12345')
  await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }))
  expect(await screen.findByText('Mật khẩu nhập lại không khớp')).toBeInTheDocument()
  expect(resetCalls).toBe(0)
})

it('Gửi lại mã mờ 60 giây sau khi gửi', async () => {
  server.use(http.post('*/api/v1/auth/password/forgot', noContent))
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const { user } = renderWithProviders(<ForgotPasswordPage />, { route: '/quen-mat-khau' })
  await sendCode(user)
  expect(await screen.findByRole('button', { name: /^Gửi lại mã \(\d+s\)$/ })).toBeDisabled()
  await act(async () => {
    vi.advanceTimersByTime(60_000)
  })
  expect(await screen.findByRole('button', { name: 'Gửi lại mã' })).toBeEnabled()
})

it('có gợi ý tài khoản Google không dùng mật khẩu', () => {
  renderWithProviders(<ForgotPasswordPage />)
  expect(
    screen.getByText(
      'Tài khoản đăng nhập bằng Google không dùng mật khẩu — hãy bấm Tiếp tục với Google ở trang Đăng nhập.'
    )
  ).toBeInTheDocument()
})
