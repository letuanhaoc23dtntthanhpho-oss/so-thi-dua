import { http, HttpResponse } from 'msw'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConfigProvider, App as AntdApp } from 'antd'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it } from 'vitest'
import { AuthProvider } from '../../src/auth/AuthProvider'
import { intendedPath } from '../../src/auth/route-for-user'
import { shouldRetry } from '../../src/lib/query-client'
import { appRoutes } from '../../src/router'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { setViewport } from '../utils/viewport'

function mount(initial: string) {
  setViewport(1440)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, retry: shouldRetry }, mutations: { retry: false } }
  })
  const router = createMemoryRouter(appRoutes, { initialEntries: [initial] })
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider>
        <AntdApp>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  )
  return { router }
}

it('/auth/me lỗi 5xx thoáng qua được thử lại, không bị coi là đăng xuất', async () => {
  let calls = 0
  server.use(
    http.get('*/api/v1/auth/me', () => {
      calls += 1
      return calls < 3
        ? HttpResponse.json({ error: { code: 'internal_error', message: 'x' } }, { status: 500 })
        : HttpResponse.json(makeMe({ user: { status: 'PENDING' } }))
    })
  )
  const { router } = mount('/')
  await waitFor(() => expect(router.state.location.pathname).toBe('/cho-duyet'))
  expect(calls).toBe(3)
})

it('/auth/me lỗi kéo dài hiện màn hình lỗi với nút Thử lại (không chuyển /dang-nhap)', async () => {
  let fail = true
  server.use(
    http.get('*/api/v1/auth/me', () =>
      fail
        ? HttpResponse.json({ error: { code: 'internal_error', message: 'x' } }, { status: 500 })
        : HttpResponse.json(makeMe({ user: { status: 'PENDING' } }))
    )
  )
  const { router } = mount('/')
  const btn = await screen.findByRole('button', { name: 'Thử lại' })
  expect(router.state.location.pathname).toBe('/')
  fail = false
  await userEvent.setup().click(btn)
  await waitFor(() => expect(router.state.location.pathname).toBe('/cho-duyet'))
})

it('chưa đăng nhập: giữ địa chỉ định vào và quay lại sau khi đăng nhập', async () => {
  let loggedIn = false
  const me = makeMe()
  server.use(
    http.get('*/api/v1/auth/me', () =>
      loggedIn
        ? HttpResponse.json(me)
        : HttpResponse.json({ error: { code: 'unauthenticated', message: 'x' } }, { status: 401 })
    ),
    http.post('*/api/v1/auth/login', () => {
      loggedIn = true
      return HttpResponse.json(me)
    })
  )
  const { router } = mount('/tai-khoan/doi-mat-khau?x=1')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'an@truong.vn')
  await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau123')
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/tai-khoan/doi-mat-khau'))
  expect(router.state.location.search).toBe('?x=1')
})

it('intendedPath chỉ nhận đường dẫn trong app', () => {
  expect(intendedPath({ from: { pathname: '/ne-nep', search: '?a=1' } })).toBe('/ne-nep?a=1')
  expect(intendedPath({ from: { pathname: '/dang-nhap' } })).toBeNull()
  expect(intendedPath({ from: { pathname: '//evil.com' } })).toBeNull()
  expect(intendedPath(null)).toBeNull()
})
