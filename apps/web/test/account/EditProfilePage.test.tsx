import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'
import { EditProfilePage } from '../../src/pages/account/EditProfilePage'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'

it('không còn công tắc Chấm tự động; có khối Thông báo', () => {
  renderWithProviders(<EditProfilePage />, { me: makeMe() })
  expect(screen.queryByRole('switch', { name: 'Chấm tự động' })).not.toBeInTheDocument()
  expect(screen.getByText('Thông báo trên thiết bị này')).toBeInTheDocument()
})

it('Lưu họ tên gửi PATCH và báo thành công', async () => {
  let body: unknown
  server.use(
    http.patch('*/api/v1/account', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(makeMe({ user: { fullName: 'Lò Văn Bình' } }))
    })
  )
  const { user } = renderWithProviders(<EditProfilePage />, { me: makeMe() })
  const input = screen.getByLabelText('Họ tên')
  await user.clear(input)
  await user.type(input, 'Lò Văn Bình')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(body).toEqual({ fullName: 'Lò Văn Bình' }))
  expect(await screen.findByText('Đã cập nhật họ tên')).toBeInTheDocument()
})
