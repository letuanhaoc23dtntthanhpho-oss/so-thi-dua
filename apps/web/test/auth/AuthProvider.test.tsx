import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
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

it('đã xác minh email => đồng bộ subscription một lần', async () => {
  vi.mocked(push.syncPushSubscription).mockClear()
  renderWithProviders(<PendingPage />, { me: makeMe({ user: { status: 'PENDING' } }) })
  await waitFor(() => expect(push.syncPushSubscription).toHaveBeenCalledTimes(1))
})
