import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { PushToggle } from '../../src/components/PushToggle'
import * as push from '../../src/lib/push'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

vi.mock('../../src/lib/push', () => ({
  pushEnvironment: vi.fn(),
  currentSubscription: vi.fn(),
  enablePush: vi.fn(),
  disablePush: vi.fn().mockResolvedValue(undefined),
  syncPushSubscription: vi.fn().mockResolvedValue(undefined)
}))

const me = makeMe()
const key = (publicKey: string | null) =>
  server.use(http.get('*/api/v1/push/vapid-public-key', () => HttpResponse.json({ publicKey })))

beforeEach(() => {
  vi.mocked(push.currentSubscription).mockResolvedValue(null)
})

it('không hỗ trợ: hiện chữ, không gọi API', () => {
  vi.mocked(push.pushEnvironment).mockReturnValue('unsupported')
  renderWithProviders(<PushToggle />, { me })
  expect(screen.getByText('Trình duyệt này không hỗ trợ thông báo')).toBeInTheDocument()
})

it('iOS chưa cài: hướng dẫn Thêm vào Màn hình chính', () => {
  vi.mocked(push.pushEnvironment).mockReturnValue('ios-needs-install')
  renderWithProviders(<PushToggle />, { me })
  expect(screen.getByText(/Thêm vào Màn hình chính/)).toBeInTheDocument()
})

it('máy chủ chưa có khóa: switch mờ', async () => {
  vi.mocked(push.pushEnvironment).mockReturnValue('supported')
  key(null)
  renderWithProviders(<PushToggle />, { me })
  expect(await screen.findByText('Máy chủ chưa bật thông báo')).toBeInTheDocument()
  expect(screen.getByRole('switch', { name: 'Thông báo trên thiết bị này' })).toBeDisabled()
})

it('bật thành công', async () => {
  vi.mocked(push.pushEnvironment).mockReturnValue('supported')
  vi.mocked(push.enablePush).mockResolvedValue('on')
  key('AQID')
  const { user } = renderWithProviders(<PushToggle />, { me })
  const sw = screen.getByRole('switch', { name: 'Thông báo trên thiết bị này' })
  await waitFor(() => expect(sw).toBeEnabled())
  expect(sw).not.toBeChecked()
  await user.click(sw)
  expect(push.enablePush).toHaveBeenCalledWith('AQID')
  expect(await screen.findByText('Đã bật thông báo trên thiết bị này')).toBeInTheDocument()
  await waitFor(() => expect(sw).toBeChecked())
})

it('bị chặn khi bật', async () => {
  vi.mocked(push.pushEnvironment).mockReturnValue('supported')
  vi.mocked(push.enablePush).mockResolvedValue('denied')
  key('AQID')
  const { user } = renderWithProviders(<PushToggle />, { me })
  const sw = screen.getByRole('switch', { name: 'Thông báo trên thiết bị này' })
  await waitFor(() => expect(sw).toBeEnabled())
  await user.click(sw)
  expect(
    await screen.findByText('Bạn đã chặn thông báo — hãy cho phép trong cài đặt trình duyệt')
  ).toBeInTheDocument()
})
