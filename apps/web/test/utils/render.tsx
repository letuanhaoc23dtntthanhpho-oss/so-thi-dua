import type { ReactElement } from 'react'
import { render, type RenderResult } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { ConfigProvider, App as AntdApp } from 'antd'
import viVN from 'antd/locale/vi_VN'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { ME_KEY, type MeResponse } from '../../src/api/auth'
import { AuthProvider } from '../../src/auth/AuthProvider'
import { appRoutes } from '../../src/router'
import { appTheme } from '../../src/theme'

export interface RenderOptions {
  /** Seed vào cache `['me']`; mặc định `null` (chưa đăng nhập). */
  me?: MeResponse | null
  /** Đường dẫn mà `ui` được gắn vào; các route thật khác vẫn có để kiểm tra điều hướng. */
  route?: string
}

/**
 * Render `ui` (không qua guard) tại `route` trong memory router chứa toàn bộ route của app.
 */
export function renderWithProviders(
  ui: ReactElement,
  opts: RenderOptions = {}
): RenderResult & {
  router: ReturnType<typeof createMemoryRouter>
  user: UserEvent
  queryClient: QueryClient
} {
  const route = opts.route ?? '/__test__'
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } }
  })
  queryClient.setQueryData(ME_KEY, opts.me ?? null)

  const router = createMemoryRouter(
    [{ path: route, element: ui }, ...appRoutes.filter((r) => r.path !== route)],
    { initialEntries: [route] }
  )
  const user = userEvent.setup({
    ...(vi.isFakeTimers() ? { advanceTimers: (ms: number) => void vi.advanceTimersByTime(ms) } : {})
  })
  const result = render(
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
  return { ...result, router, user, queryClient }
}
