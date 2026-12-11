import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ME_KEY } from '../../src/api/auth'
import { PendingPage } from '../../src/pages/auth/PendingPage'
import * as push from '../../src/lib/push'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

vi.mock('../../src/lib/push', () => ({
  pushEnvironment: () => 'unsupported',
  currentSubscription: vi.fn().mockResolvedValue(null),
  enablePush: vi.fn(),
  disablePush: vi.fn().mockResolvedValue(undefined),
  syncPushSubscription: vi.fn().mockResolvedValue(undefined)
}))

it('đăng xuất gỡ subscription trước khi gọi /auth/logout (D-57)', async () => {
  const order: string[] = []
  vi.mocked(push.disablePush).mockImplementation(async () => {
    order.push('disablePush')
  })
  server.use(
    http.post('*/api/v1/auth/logout', () => {
      order.push('logout')
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<PendingPage />, {
    me: makeMe({ user: { status: 'PENDING' } })
  })
  await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))
  await waitFor(() => expect(order).toEqual(['disablePush', 'logout']))
})

it('đăng xuất lỗi máy chủ vẫn xóa phiên cục bộ và báo cảnh báo', async () => {
  server.use(
    http.post('*/api/v1/auth/logout', () =>
      HttpResponse.json({ code: 'internal_error' }, { status: 500 })
    )
  )
  const { user, queryClient } = renderWithProviders(<PendingPage />, {
    me: makeMe({ user: { status: 'PENDING' } })
  })
  await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))
  expect(await screen.findByText(/chưa kết nối được máy chủ/)).toBeInTheDocument()
  expect(queryClient.getQueryData(ME_KEY)).toBeNull()
})

it('đã xác minh email => đồng bộ subscription một lần', async () => {
  vi.mocked(push.syncPushSubscription).mockClear()
  renderWithProviders(<PendingPage />, { me: makeMe({ user: { status: 'PENDING' } }) })
  await waitFor(() => expect(push.syncPushSubscription).toHaveBeenCalledTimes(1))
})
