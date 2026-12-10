import { http, HttpResponse } from 'msw'
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ChangePasswordForm } from '../../src/pages/account/ChangePasswordForm'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'

async function fill(
  user: ReturnType<typeof renderWithProviders>['user'],
  current: string,
  next: string,
  again = next
) {
  await user.type(screen.getByLabelText('Mật khẩu hiện tại'), current)
  await user.type(screen.getByLabelText('Mật khẩu mới'), next)
  await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), again)
  await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
}

it('đổi mật khẩu thành công gửi đúng body và xóa form', async () => {
  let body: unknown
  server.use(
    http.post('*/api/v1/account/password', async ({ request }) => {
      body = await request.json()
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<ChangePasswordForm />)
  await fill(user, 'cu123456', 'moi12345')
  expect(
    await screen.findByText('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.')
  ).toBeInTheDocument()
  expect(body).toEqual({ currentPassword: 'cu123456', newPassword: 'moi12345' })
  expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveValue('')
})

it('sai mật khẩu hiện tại hiện thông điệp máy chủ', async () => {
  server.use(
    http.post('*/api/v1/account/password', () =>
      HttpResponse.json(
        { error: { code: 'invalid_password', message: 'Mật khẩu không đúng' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<ChangePasswordForm />)
  await fill(user, 'sai', 'moi12345')
  expect(await screen.findByText('Mật khẩu không đúng')).toBeInTheDocument()
})

it('mật khẩu mới trùng hiện tại bị chặn', async () => {
  const { user } = renderWithProviders(<ChangePasswordForm />)
  await fill(user, 'giongnhau1', 'giongnhau1')
  expect(await screen.findByText('Mật khẩu mới phải khác mật khẩu hiện tại')).toBeInTheDocument()
})
