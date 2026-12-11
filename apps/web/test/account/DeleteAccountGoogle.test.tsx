import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { DeleteAccountModal } from '../../src/pages/account/DeleteAccountModal'
import { ProfilePage } from '../../src/pages/account/ProfilePage'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

const googleMe = () => makeMe({ user: { hasPassword: false, googleLinked: true } })

it('không có mật khẩu: modal xóa hiện nút Xác nhận bằng Google, không có ô mật khẩu', async () => {
  renderWithProviders(<DeleteAccountModal open onClose={() => {}} />, { me: googleMe() })
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).queryByLabelText('Mật khẩu')).toBeNull()
  expect(within(dialog).getByRole('link', { name: /Xác nhận bằng Google/ })).toHaveAttribute(
    'href',
    '/api/v1/auth/google/start?intent=reauth_delete&next=%2Ftai-khoan%2Fthong-tin'
  )
})

it('có mật khẩu: vẫn ô mật khẩu như cũ', async () => {
  renderWithProviders(<DeleteAccountModal open onClose={() => {}} />, { me: makeMe() })
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByLabelText('Mật khẩu')).toBeInTheDocument()
  expect(within(dialog).queryByText(/Xác nhận bằng Google/)).toBeNull()
})

it('?xac_nhan_xoa=1: modal xác nhận cuối mở sẵn, Xóa gửi body {} và xóa param khỏi URL', async () => {
  let body: unknown = 'none'
  server.use(
    http.delete('*/api/v1/account', async ({ request }) => {
      body = await request.json()
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { router, user } = renderWithProviders(<ProfilePage />, {
    me: googleMe(),
    route: '/tai-khoan/thong-tin?xac_nhan_xoa=1'
  })
  const dialog = await screen.findByRole('dialog')
  expect(router.state.location.search).toBe('')
  await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))
  await waitFor(() => expect(body).toEqual({}))
  await waitFor(() => expect(router.state.location.pathname).toBe('/dang-nhap'))
})

it('?loi=google_reauth_mismatch: hiện Alert và xóa param', async () => {
  const { router } = renderWithProviders(<ProfilePage />, {
    me: googleMe(),
    route: '/tai-khoan/thong-tin?loi=google_reauth_mismatch'
  })
  expect(
    await screen.findByText('Tài khoản Google vừa chọn không phải tài khoản đang đăng nhập.')
  ).toBeInTheDocument()
  expect(router.state.location.search).toBe('')
})
