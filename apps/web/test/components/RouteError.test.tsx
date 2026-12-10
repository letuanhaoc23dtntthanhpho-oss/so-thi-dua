import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { RouteError } from '../../src/components/RouteError'

function renderWithError(error: Error) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <div>ok</div>,
        loader: () => {
          throw error
        },
        errorElement: <RouteError />
      }
    ],
    { initialEntries: ['/'] }
  )
  return render(<RouterProvider router={router} />)
}

afterEach(() => vi.restoreAllMocks())

it('lỗi tải chunk: báo bản mới và nút tải lại', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  renderWithError(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))
  expect(await screen.findByText('Ứng dụng vừa được cập nhật')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Tải lại trang' }))
  expect(reload).toHaveBeenCalledTimes(1)
  vi.unstubAllGlobals()
})

it('lỗi khác: báo lỗi chung và link về trang chủ', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  renderWithError(new Error('boom'))
  expect(await screen.findByText('Đã có lỗi xảy ra')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/')
})
