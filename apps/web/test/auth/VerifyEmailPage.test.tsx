import { http, HttpResponse } from 'msw'
import { screen } from '@testing-library/react'
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { server } from '../msw'
import { VerifyEmailPage } from '../../src/pages/auth/VerifyEmailPage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

const unverified = () => makeMe({ user: { status: 'UNVERIFIED', emailVerifiedAt: null } })

afterEach(() => vi.useRealTimers())

it('Gửi lại mã bị khóa 60 giây sau khi gửi', async () => {
  server.use(http.post('*/api/v1/auth/resend-otp', () => new HttpResponse(null, { status: 204 })))
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const { user } = renderWithProviders(<VerifyEmailPage />, { me: unverified() })
  await user.click(screen.getByRole('button', { name: 'Gửi lại mã' }))
  expect(await screen.findByRole('button', { name: 'Gửi lại mã (60s)' })).toBeDisabled()
  await act(async () => {
    vi.advanceTimersByTime(60_000)
  })
  expect(await screen.findByRole('button', { name: 'Gửi lại mã' })).toBeEnabled()
})

it('mã sai hiện thông điệp của máy chủ', async () => {
  server.use(
    http.post('*/api/v1/auth/verify-email', () =>
      HttpResponse.json(
        { error: { code: 'otp_invalid', message: 'Mã xác nhận không đúng' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<VerifyEmailPage />, { me: unverified() })
  await user.keyboard('123456') // Input.OTP tự focus ô đầu; đủ 6 số thì tự gửi
  expect(await screen.findByText('Mã xác nhận không đúng')).toBeInTheDocument()
})

it('không gửi được thư: cảnh báo; gửi lại lỗi 503 hiện thông điệp máy chủ', async () => {
  server.use(
    http.post('*/api/v1/auth/resend-otp', () =>
      HttpResponse.json(
        {
          error: {
            code: 'mail_send_failed',
            message: 'Chưa gửi được thư, vui lòng bấm "Gửi lại mã" sau ít phút'
          }
        },
        { status: 503 }
      )
    )
  )
  const { router, user } = renderWithProviders(<VerifyEmailPage />, { me: unverified() })
  await act(async () => {
    await router.navigate('/__test__', { state: { mailFailed: true } })
  })
  expect(
    await screen.findByText('Tài khoản đã được tạo nhưng chưa gửi được thư xác nhận')
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Gửi lại mã' }))
  expect(
    await screen.findByText('Chưa gửi được thư, vui lòng bấm "Gửi lại mã" sau ít phút')
  ).toBeInTheDocument()
})
