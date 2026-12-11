import { screen } from '@testing-library/react'
import { APP_NAME } from '@sotd/shared'
import { expect, it } from 'vitest'
import { AuthLayout } from '../../src/layouts/AuthLayout'
import { renderWithProviders } from '../utils/render'

it('trang xác thực hiện chữ tên ứng dụng, không có logo', () => {
  renderWithProviders(<AuthLayout />, { route: '/dang-nhap' })
  expect(screen.getByText(APP_NAME)).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: /Logo/ })).toBeNull()
})
