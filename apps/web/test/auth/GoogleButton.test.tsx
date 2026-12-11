import { screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GoogleButton } from '../../src/pages/auth/GoogleButton'
import { renderWithProviders } from '../utils/render'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('trình duyệt thường: là link tới /auth/google/start', () => {
  renderWithProviders(<GoogleButton intent="signin" next="/" />)
  expect(screen.getByRole('link', { name: 'Tiếp tục với Google' })).toHaveAttribute(
    'href',
    '/api/v1/auth/google/start?intent=signin&next=%2F'
  )
})

it('trong Zalo/Facebook: bấm hiện hướng dẫn mở trình duyệt ngoài, không chuyển trang', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Zalo/1.0 FBAV/400'
  )
  const { user } = renderWithProviders(<GoogleButton intent="signin" next="/" />)
  await user.click(screen.getByRole('link', { name: 'Tiếp tục với Google' }))
  expect(await screen.findByText('Mở bằng trình duyệt để đăng nhập Google')).toBeInTheDocument()
  expect(
    screen.getByText(/Google không cho đăng nhập trong trình duyệt của Zalo\/Facebook/)
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sao chép liên kết' })).toBeInTheDocument()
})
