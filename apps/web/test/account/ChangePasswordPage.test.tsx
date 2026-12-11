import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ChangePasswordPage } from '../../src/pages/account/ChangePasswordPage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

it('có tiêu đề và form đổi mật khẩu', () => {
  renderWithProviders(<ChangePasswordPage />, { me: makeMe() })
  expect(screen.getByLabelText('Mật khẩu hiện tại')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Đổi mật khẩu' })).toBeInTheDocument()
})

it('tài khoản Google không dùng mật khẩu: chỉ hiện Alert, không link, không form', () => {
  renderWithProviders(<ChangePasswordPage />, { me: makeMe({ user: { hasPassword: false } }) })
  expect(
    screen.getByText('Tài khoản đăng nhập bằng Google, không dùng mật khẩu.')
  ).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Quên mật khẩu' })).toBeNull()
  expect(screen.queryByLabelText('Mật khẩu hiện tại')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Đổi mật khẩu' })).toBeNull()
})
