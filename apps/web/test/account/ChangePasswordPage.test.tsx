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
