import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { AccountPage } from '../../src/pages/account/AccountPage'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

const classes = [
  {
    id: 'c1',
    name: '10A1',
    deletedAt: null,
    homeroomTeacher: null,
    monitor: null,
    studentCount: 30
  },
  {
    id: 'c2',
    name: '10A2',
    deletedAt: null,
    homeroomTeacher: null,
    monitor: null,
    studentCount: 30
  }
]
let myRequest: unknown = null
beforeEach(() => {
  myRequest = null
  server.use(
    http.get('*/api/v1/classes', () => HttpResponse.json(classes)),
    http.get('*/api/v1/account/class-change', () => HttpResponse.json({ request: myRequest }))
  )
})

it('GV chưa thuộc Tổ nào thấy "Tổ: Chưa có tổ"', () => {
  renderWithProviders(<AccountPage />, {
    me: makeMe({ user: { role: 'TEACHER' }, department: null })
  })
  expect(screen.getByText('Tổ: Chưa có tổ')).toBeInTheDocument()
})

it('HS không thấy công tắc Chấm tự động', () => {
  renderWithProviders(<AccountPage />, { me: makeMe({ user: { role: 'STUDENT' } }) })
  expect(screen.queryByRole('switch', { name: 'Chấm tự động' })).not.toBeInTheDocument()
})

it('GV tắt Chấm tự động gửi PATCH /account/preferences', async () => {
  let body: unknown
  server.use(
    http.patch('*/api/v1/account/preferences', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(
        makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true, autoScore: false } })
      )
    })
  )
  const { user } = renderWithProviders(<AccountPage />, {
    me: makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true, autoScore: true } })
  })
  await user.click(screen.getByRole('switch', { name: 'Chấm tự động' }))
  await waitFor(() => expect(body).toEqual({ autoScore: false }))
})

it('xóa tài khoản cần mật khẩu, thành công thì về trang đăng nhập', async () => {
  server.use(http.delete('*/api/v1/account', () => new HttpResponse(null, { status: 204 })))
  const { router, user } = renderWithProviders(<AccountPage />, {
    me: makeMe(),
    route: '/tai-khoan'
  })
  await user.click(screen.getByRole('button', { name: 'Xóa tài khoản' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByRole('button', { name: 'Xóa' })).toBeDisabled()
  await user.type(within(dialog).getByLabelText('Mật khẩu'), 'matkhau123')
  await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/dang-nhap'))
  expect(await screen.findByText('Đã xóa tài khoản')).toBeInTheDocument()
})

it('HS thấy "Xin đổi lớp", Select không có lớp hiện tại, gửi POST { toClassId }', async () => {
  let body: unknown
  server.use(
    http.post('*/api/v1/account/class-change', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({}, { status: 201 })
    })
  )
  const { user } = renderWithProviders(<AccountPage />, { me: makeMe() })
  expect(screen.getByText('Xin đổi lớp')).toBeInTheDocument()
  const select = screen.getByRole('combobox', { name: 'Lớp muốn chuyển tới' })
  await user.click(select)
  expect(await screen.findByTitle('10A2')).toBeInTheDocument()
  expect(screen.queryByTitle('10A1')).not.toBeInTheDocument()
  await user.click(screen.getByTitle('10A2'))
  await user.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }))
  await waitFor(() => expect(body).toEqual({ toClassId: 'c2' }))
})

it('yêu cầu PENDING: hiện "Đang chờ duyệt: 10A2" và ẩn form', async () => {
  myRequest = {
    id: 'r1',
    fromClassName: '10A1',
    toClassId: 'c2',
    toClassName: '10A2',
    status: 'PENDING',
    createdAt: '2026-12-09T01:00:00Z',
    decidedAt: null
  }
  renderWithProviders(<AccountPage />, { me: makeMe() })
  expect(await screen.findByText('Đang chờ duyệt: 10A2')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Gửi yêu cầu' })).not.toBeInTheDocument()
})

it('yêu cầu REJECTED: hiện thông báo kèm form gửi lại', async () => {
  myRequest = {
    id: 'r1',
    fromClassName: '10A1',
    toClassId: 'c2',
    toClassName: '10A2',
    status: 'REJECTED',
    createdAt: '2026-12-09T01:00:00Z',
    decidedAt: '2026-12-09T02:00:00Z'
  }
  renderWithProviders(<AccountPage />, { me: makeMe() })
  expect(await screen.findByText('Yêu cầu bị từ chối')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Gửi yêu cầu' })).toBeInTheDocument()
})

it('GV không thấy khối Xin đổi lớp', () => {
  renderWithProviders(<AccountPage />, { me: makeMe({ user: { role: 'TEACHER' } }) })
  expect(screen.queryByText('Xin đổi lớp')).not.toBeInTheDocument()
})

it('có khối Thông báo trên thiết bị này', () => {
  renderWithProviders(<AccountPage />, { me: makeMe() })
  expect(screen.getByText('Thông báo trên thiết bị này')).toBeInTheDocument()
  expect(screen.getByText('Trình duyệt này không hỗ trợ thông báo')).toBeInTheDocument()
})

it('có link Quyền riêng tư & AI trỏ tới /quyen-rieng-tu', () => {
  renderWithProviders(<AccountPage />, { me: makeMe({ user: { role: 'TEACHER' } }) })
  expect(screen.getByRole('link', { name: 'Quyền riêng tư & AI' })).toHaveAttribute(
    'href',
    '/quyen-rieng-tu'
  )
})
