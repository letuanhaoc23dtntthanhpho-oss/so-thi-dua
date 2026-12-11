import { screen } from '@testing-library/react'
import { APP_NAME } from '@sotd/shared'
import { expect, it } from 'vitest'
import { AuthLayout } from '../../src/layouts/AuthLayout'
import { renderWithProviders } from '../utils/render'

it('trang xác thực không hiện logo và tên trường', () => {
  renderWithProviders(<AuthLayout />, { route: '/dang-nhap' })
  expect(screen.queryByRole('img', { name: /Logo/ })).toBeNull()
  expect(screen.queryByText(APP_NAME)).toBeNull()
})
