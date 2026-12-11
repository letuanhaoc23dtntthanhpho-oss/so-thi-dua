import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { UserMenu } from '../../src/layouts/UserMenu'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

it('bấm Tài khoản: thấy họ tên, vai trò · lớp, 5 mục và link quyền riêng tư', async () => {
  setViewport(1440)
  const { user } = renderWithProviders(<UserMenu />, { me: makeMe() })
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  expect(await screen.findByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByText('Học sinh · Lớp 10A1')).toBeInTheDocument()
  for (const name of [
    'Xem thông tin cá nhân',
    'Thay đổi thông tin cá nhân',
    'Đổi mật khẩu',
    'Xóa tài khoản',
    'Đăng xuất'
  ]) {
    expect(screen.getByText(name)).toBeInTheDocument()
  }
  expect(screen.getByRole('link', { name: 'Quyền riêng tư' })).toHaveAttribute(
    'href',
    '/quyen-rieng-tu'
  )
  expect(screen.getByRole('link', { name: /Xem thông tin cá nhân/ })).toHaveAttribute(
    'href',
    '/tai-khoan/thong-tin'
  )
})

it('GV: dòng phụ chỉ hiện vai trò', async () => {
  setViewport(1440)
  const { user } = renderWithProviders(<UserMenu />, {
    me: makeMe({ user: { role: 'TEACHER' } })
  })
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  expect(await screen.findByText('Giáo viên')).toBeInTheDocument()
})

it('Đăng xuất gọi /auth/logout', async () => {
  setViewport(1440)
  let called = false
  server.use(
    http.post('*/api/v1/auth/logout', () => {
      called = true
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<UserMenu />, { me: makeMe() })
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  await user.click(await screen.findByRole('button', { name: /Đăng xuất/ }))
  await waitFor(() => expect(called).toBe(true))
})

it('Xóa tài khoản mở hộp thoại, cần mật khẩu, xong về trang đăng nhập', async () => {
  setViewport(1440)
  server.use(http.delete('*/api/v1/account', () => new HttpResponse(null, { status: 204 })))
  const { router, user } = renderWithProviders(<UserMenu />, { me: makeMe() })
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  await user.click(await screen.findByRole('button', { name: /Xóa tài khoản/ }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByRole('button', { name: 'Xóa' })).toBeDisabled()
  await user.type(within(dialog).getByLabelText('Mật khẩu'), 'matkhau123')
  await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/dang-nhap'))
})

it('mobile: mở bằng Drawer dưới', async () => {
  setViewport(390)
  const { user } = renderWithProviders(<UserMenu />, { me: makeMe() })
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Đổi mật khẩu')).toBeInTheDocument()
})

it('tài khoản Google không dùng mật khẩu: ẩn mục Đổi mật khẩu', async () => {
  setViewport(1440)
  const { user } = renderWithProviders(<UserMenu />, {
    me: makeMe({ user: { hasPassword: false, googleLinked: true } })
  })
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  await screen.findByText('Xóa tài khoản')
  expect(screen.queryByText('Đổi mật khẩu')).toBeNull()
})
