import { http, HttpResponse } from 'msw'
import { render, screen, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ConfigProvider, App as AntdApp } from 'antd'
import viVN from 'antd/locale/vi_VN'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { ME_KEY } from '../src/api/auth'
import { AuthProvider } from '../src/auth/AuthProvider'
import { appRoutes } from '../src/router'
import { appTheme } from '../src/theme'
import { APP_NAME } from '@sotd/shared'
import { server } from './msw'
import { App } from '../src/App'
import { makeMe } from './fixtures/me'

it('người đã đăng nhập thấy tên ứng dụng và trạng thái máy chủ', async () => {
  server.use(
    http.get('*/api/v1/auth/me', () => HttpResponse.json(makeMe())),
    http.get('*/api/v1/health', () => HttpResponse.json({ status: 'ok', db: 'ok' }))
  )
  render(<App />)
  expect(await screen.findByRole('heading', { name: APP_NAME })).toBeInTheDocument()
  expect(screen.queryByText(/Máy chủ:/)).toBeNull()
})

it('báo máy chủ lỗi khi health 503', async () => {
  server.use(
    http.get('*/api/v1/auth/me', () => HttpResponse.json(makeMe())),
    http.get('*/api/v1/health', () =>
      HttpResponse.json({ status: 'degraded', db: 'down' }, { status: 503 })
    )
  )
  render(<App />)
  expect(await screen.findByText('Máy chủ: gián đoạn')).toBeInTheDocument()
})

it('chưa đăng nhập thì chuyển sang trang đăng nhập', async () => {
  server.use(
    http.get('*/api/v1/auth/me', () =>
      HttpResponse.json(
        { error: { code: 'unauthenticated', message: 'Chưa đăng nhập' } },
        { status: 401 }
      )
    )
  )
  render(<App />)
  expect(await screen.findByRole('heading', { name: /thông tin đăng nhập/i })).toBeInTheDocument()
})

it('route tải theo lazy: trang tải được và có route lazy', async () => {
  server.use(http.get('*/api/v1/classes', () => HttpResponse.json([])))
  const hasLazy = (routes: RouteObject[]): boolean =>
    routes.some((r) => 'lazy' in r || (r.children ? hasLazy(r.children) : false))
  expect(hasLazy(appRoutes)).toBe(true)

  const me = makeMe({ user: { role: 'TEACHER' } })
  const queryClient = new QueryClient()
  queryClient.setQueryData(ME_KEY, me)
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/tai-khoan'] })
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={viVN} theme={appTheme}>
        <AntdApp>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  )
  expect(
    await screen.findByRole('heading', { name: 'Thông tin cá nhân' }, { timeout: 10_000 })
  ).toBeInTheDocument()
})

it('/xac-nhan-email chuyển hẳn sang trang khách (người PENDING đã đăng nhập tới /cho-duyet)', async () => {
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/xac-nhan-email'] })
  const queryClient = new QueryClient()
  queryClient.setQueryData(ME_KEY, makeMe({ user: { status: 'PENDING' } }))
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={viVN} theme={appTheme}>
        <AntdApp>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  )
  await waitFor(() => expect(router.state.location.pathname).toBe('/cho-duyet'))
})
