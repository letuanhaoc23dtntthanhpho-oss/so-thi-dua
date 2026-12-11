import { http, HttpResponse } from 'msw'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigProvider, App as AntdApp } from 'antd'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ME_KEY } from '../../src/api/auth'
import { CHAT_STORAGE_KEY } from '../../src/assistant/chat-storage'
import { tourStore } from '../../src/assistant/tour-store'
import { makeMe } from '../fixtures/me'
import { AssistantRoot, IDLE_ROBOT_Z_INDEX } from '../../src/assistant/AssistantRoot'
import { AuthProvider } from '../../src/auth/AuthProvider'
import { server } from '../msw'

function renderRoot(assistant: boolean, me: ReturnType<typeof makeMe> | null = null) {
  server.use(
    http.get('*/api/v1/auth/providers', () => HttpResponse.json({ google: false, assistant }))
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData(ME_KEY, me)
  const router = createMemoryRouter(
    [
      {
        element: <AssistantRoot />,
        children: [{ path: '/dang-nhap', element: <p>Trang đăng nhập</p> }]
      }
    ],
    { initialEntries: ['/dang-nhap'] }
  )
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
  return { queryClient }
}

describe('AssistantRoot', () => {
  it('render trang con và hiện robot khi máy chủ bật trợ lý; bấm robot mở khung chat', async () => {
    renderRoot(true)
    expect(screen.getByText('Trang đăng nhập')).toBeInTheDocument()
    const robot = await screen.findByRole('button', { name: 'Mở trợ lý robot' })
    await userEvent.setup().click(robot)
    expect(await screen.findByLabelText('Câu hỏi cho trợ lý')).toBeInTheDocument()
  })

  it('ẩn robot khi trợ lý tắt', async () => {
    renderRoot(false)
    expect(screen.getByText('Trang đăng nhập')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('button', { name: 'Mở trợ lý robot' })).toBeNull()
  })

  it('đăng xuất hoặc đổi tài khoản: xóa chat đã lưu, dừng tour, khung chat dựng lại (không lộ cho người sau)', async () => {
    const { queryClient } = renderRoot(true, makeMe({ user: { id: 'u1', role: 'TEACHER' } }))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Mở trợ lý robot' }))
    const box = await screen.findByLabelText('Câu hỏi cho trợ lý')
    server.use(
      http.post('*/api/v1/assistant/chat', () =>
        HttpResponse.json({ kind: 'chat', answer: 'đáp riêng tư', steps: [] })
      )
    )
    await user.type(box, 'hỏi riêng tư')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    await screen.findByText('đáp riêng tư')
    expect(sessionStorage.getItem(CHAT_STORAGE_KEY)).not.toBeNull()
    act(() => tourStore.start([{ target: 'nav.scoring', title: 't', body: 'b' }]))
    expect(tourStore.getState().active).toBe(true)

    // Đăng xuất (khách).
    act(() => queryClient.setQueryData(ME_KEY, null))
    await waitFor(() => expect(sessionStorage.getItem(CHAT_STORAGE_KEY)).toBeNull())
    expect(tourStore.getState().active).toBe(false)
    expect(screen.queryByText('hỏi riêng tư')).toBeNull()
    expect(screen.queryByText('đáp riêng tư')).toBeNull()
  })

  it('tải lại trang (me đang tải) không xóa chat của chính mình', async () => {
    sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify([{ id: '1', role: 'user', text: 'tin cũ' }])
    )
    renderRoot(true, makeMe({ user: { id: 'u1', role: 'TEACHER' } }))
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Mở trợ lý robot' }))
    expect(await screen.findByText('tin cũ')).toBeInTheDocument()
  })

  it('robot rảnh nằm dưới Modal/Drawer của antd (z-index < 1000)', async () => {
    renderRoot(true)
    const robot = await screen.findByRole('button', { name: 'Mở trợ lý robot' })
    expect(IDLE_ROBOT_Z_INDEX).toBeLessThan(1000)
    expect(robot.parentElement).toHaveStyle({ zIndex: String(IDLE_ROBOT_Z_INDEX) })
  })
})
