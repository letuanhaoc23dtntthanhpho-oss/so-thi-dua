import { screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PendingPage } from '../../src/pages/auth/PendingPage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

beforeEach(() =>
  vi.useFakeTimers({ now: new Date('2026-12-09T02:05:00Z'), shouldAdvanceTime: true })
)
afterEach(() => vi.useRealTimers())

it('Chờ duyệt: hiện tên, nhãn, vai trò, lớp; không có nút gửi lại', () => {
  renderWithProviders(<PendingPage />, {
    me: makeMe({
      user: { fullName: 'Lò Văn An', status: 'PENDING', role: 'STUDENT', className: '10A1' }
    })
  })
  expect(screen.getByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByText('Chờ duyệt')).toBeInTheDocument()
  expect(screen.getByText('Học sinh · 10A1')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Gửi duyệt lại/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument()
})

it('Bị từ chối 1 lần: nút Gửi duyệt lại bật', () => {
  renderWithProviders(<PendingPage />, {
    me: makeMe({
      user: { status: 'REJECTED', rejectCount: 1, lastRejectedAt: '2026-12-09T02:04:00Z' }
    })
  })
  expect(screen.getByText('Bị từ chối')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Gửi duyệt lại' })).toBeEnabled()
})

it('Bị từ chối 3 lần trong 10 phút: nút khóa, hiện thời gian chờ', () => {
  renderWithProviders(<PendingPage />, {
    me: makeMe({
      user: { status: 'REJECTED', rejectCount: 3, lastRejectedAt: '2026-12-09T02:00:00Z' }
    })
  })
  expect(screen.getByRole('button', { name: 'Gửi duyệt lại sau 05:00' })).toBeDisabled()
})

it('Đã xóa: nhãn Đã xóa, không có nút gửi lại', () => {
  renderWithProviders(<PendingPage />, {
    me: makeMe({ user: { status: 'ACTIVE', deletedAt: '2026-12-01T00:00:00Z' } })
  })
  expect(screen.getByText('Đã xóa')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Gửi duyệt lại/ })).not.toBeInTheDocument()
})

it('Chờ duyệt: mời bật thông báo (D-54); đã xóa thì không', () => {
  const { unmount } = renderWithProviders(<PendingPage />, {
    me: makeMe({ user: { status: 'PENDING' } })
  })
  expect(
    screen.getByText('Bật thông báo để biết ngay khi tài khoản được duyệt.')
  ).toBeInTheDocument()
  expect(screen.getByText('Thông báo trên thiết bị này')).toBeInTheDocument()
  unmount()
  renderWithProviders(<PendingPage />, {
    me: makeMe({ user: { status: 'ACTIVE', deletedAt: '2026-12-01T00:00:00Z' } })
  })
  expect(
    screen.queryByText('Bật thông báo để biết ngay khi tài khoản được duyệt.')
  ).not.toBeInTheDocument()
})
