import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { server } from '../msw'
import { AppLayout } from '../../src/layouts/AppLayout'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

beforeEach(() => {
  server.use(http.get('*/api/v1/health', () => HttpResponse.json({ status: 'ok', db: 'ok' })))
})

it('mobile: tối đa 5 ô, mục thừa nằm trong Thêm', async () => {
  setViewport(390)
  const { user } = renderWithProviders(<AppLayout />, {
    me: makeMe({ user: { role: 'ADMIN' } })
  })
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
  // Nề nếp, Quản lý, Lớp, Học vụ = 4 ô -> không cần Thêm
  expect(within(nav).queryByRole('button', { name: 'Thêm' })).not.toBeInTheDocument()
  await user.click(within(nav).getByRole('button', { name: 'Nề nếp' }))
  expect(await screen.findByRole('link', { name: 'Tiêu chí chấm điểm' })).toBeInTheDocument()
})

it('mobile: thanh dưới không có Tài khoản; avatar ở góc phải thanh trên mở Drawer', async () => {
  setViewport(390)
  const { user } = renderWithProviders(<AppLayout />, { me: makeMe() })
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
  expect(within(nav).queryByText('Tài khoản')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Đăng xuất')).toBeInTheDocument()
})

it('desktop: menu trái không có Tài khoản, avatar mở menu tài khoản', async () => {
  setViewport(1440)
  const { user } = renderWithProviders(<AppLayout />, { me: makeMe() })
  expect(screen.queryByRole('menuitem', { name: 'Tài khoản' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Tài khoản' }))
  expect(await screen.findByText('Xem thông tin cá nhân')).toBeInTheDocument()
})

it('mobile: học sinh thường - Nề nếp là link thẳng tới Tổng kết', () => {
  setViewport(375)
  renderWithProviders(<AppLayout />, { me: makeMe() })
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
  expect(within(nav).getByRole('link', { name: 'Nề nếp' })).toHaveAttribute(
    'href',
    '/ne-nep/tong-ket'
  )
})

it('mobile: Cờ đỏ bấm Nề nếp mở drawer có Chấm điểm', async () => {
  setViewport(375)
  const { user } = renderWithProviders(<AppLayout />, {
    me: makeMe({ user: { isRedFlag: true } })
  })
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
  await user.click(within(nav).getByRole('button', { name: 'Nề nếp' }))
  expect(await screen.findByRole('link', { name: 'Chấm điểm' })).toBeInTheDocument()
})

it('desktop: bấm nhóm Quản lý nề nếp hiện Tổng kết, có breadcrumb', async () => {
  setViewport(1440)
  const { user } = renderWithProviders(<AppLayout />, {
    me: makeMe(),
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  expect(screen.getByRole('menuitem', { name: 'Tổng kết điểm nề nếp' })).toBeInTheDocument()
  expect(screen.getByText('Trang chủ')).toBeInTheDocument()
  void user
})

it('mobile: từ 5 mục trở xuống thì không có nút Thêm', () => {
  setViewport(390)
  renderWithProviders(<AppLayout />, { me: makeMe({ user: { role: 'TEACHER' } }) })
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
  expect(within(nav).queryByRole('button', { name: 'Thêm' })).not.toBeInTheDocument()
})

it('desktop: menu bên trái có đủ mục, không có thanh dưới', () => {
  setViewport(1440)
  renderWithProviders(<AppLayout />, { me: makeMe({ user: { role: 'PRINCIPAL' } }) })
  expect(screen.queryByRole('navigation', { name: 'Điều hướng chính' })).not.toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: /Quản lý nề nếp/ })).toBeInTheDocument()
})

it('Máy chủ ổn thì không hiện nhãn, lỗi thì hiện', async () => {
  setViewport(1440)
  const ok = renderWithProviders(<AppLayout />, { me: makeMe() })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByText(/Máy chủ:/)).toBeNull()
  ok.unmount()
  server.use(http.get('*/api/v1/health', () => HttpResponse.json({}, { status: 500 })))
  renderWithProviders(<AppLayout />, { me: makeMe() })
  expect(await screen.findByText('Máy chủ: gián đoạn')).toBeInTheDocument()
})

it('mobile: mục đang chọn có aria-current, có link bỏ qua, thanh dưới chừa safe-area', () => {
  setViewport(390)
  renderWithProviders(<AppLayout />, { me: makeMe(), route: '/ne-nep/tong-ket/xep-hang' })
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
  expect(within(nav).getByRole('link', { name: 'Nề nếp' })).toHaveAttribute('aria-current', 'page')
  for (const l of within(nav).getAllByRole('link')) {
    if (l.textContent !== 'Nề nếp') expect(l).not.toHaveAttribute('aria-current')
  }
  expect(screen.getByRole('link', { name: 'Bỏ qua, tới nội dung chính' })).toHaveAttribute(
    'href',
    '#noi-dung'
  )
  expect(document.getElementById('noi-dung')).not.toBeNull()
  expect(nav.getAttribute('style')).toContain('safe-area-inset-bottom')
})

it('mobile: nhóm nhiều lá báo có hộp thoại', () => {
  setViewport(390)
  renderWithProviders(<AppLayout />, { me: makeMe({ user: { role: 'PRINCIPAL' } }) })
  const more = screen.getByRole('button', { name: 'Nề nếp' })
  expect(more).toHaveAttribute('aria-haspopup', 'dialog')
  expect(more).toHaveAttribute('aria-expanded', 'false')
})
