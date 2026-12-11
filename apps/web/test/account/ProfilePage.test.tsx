import { http, HttpResponse } from 'msw'
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { server } from '../msw'
import { ProfilePage } from '../../src/pages/account/ProfilePage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

const profile = {
  userId: 'u1',
  fullName: 'Lò Văn An',
  email: 'an@truong.vn',
  className: '10A1',
  gender: 'MALE',
  dateOfBirth: '2012-03-05',
  ethnicity: 'Thái',
  nationalId: '022012345678',
  phone: null,
  parentPhone: '0912345678'
}

it('học sinh: khối Hồ sơ học sinh chỉ đọc (ngày sinh dd/mm/yyyy)', async () => {
  server.use(http.get('*/api/v1/account/profile', () => HttpResponse.json(profile)))
  renderWithProviders(<ProfilePage />, { me: makeMe() })
  expect(await screen.findByText('Hồ sơ học sinh')).toBeInTheDocument()
  expect(screen.getByText('05/03/2012')).toBeInTheDocument()
  expect(screen.getByText('Thái')).toBeInTheDocument()
  expect(screen.getByText('022012345678')).toBeInTheDocument()
  expect(screen.getByText('0912345678')).toBeInTheDocument()
})

it('học sinh: thông tin chỉ đọc và nút Thay đổi thông tin', () => {
  server.use(http.get('*/api/v1/account/profile', () => HttpResponse.json(null)))
  renderWithProviders(<ProfilePage />, { me: makeMe() })
  expect(screen.getByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByText('an@truong.vn')).toBeInTheDocument()
  expect(screen.getByText('10A1')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Thay đổi thông tin' })).toHaveAttribute(
    'href',
    '/tai-khoan/chinh-sua'
  )
})

it('GV không hiện dòng Tổ; GVCN và nề nếp hiện chức vụ', () => {
  renderWithProviders(<ProfilePage />, {
    me: makeMe({
      user: { role: 'TEACHER', isDisciplineTeacher: true },
      homeroomClasses: [{ id: 'c1', name: '10A1' }]
    })
  })
  expect(screen.queryByText('Tổ')).toBeNull()
  expect(screen.getByText(/GVCN lớp 10A1/)).toBeInTheDocument()
  expect(screen.getByText(/GV phụ trách nề nếp/)).toBeInTheDocument()
})

it('hiện Tag Đăng nhập bằng Google khi googleLinked', () => {
  renderWithProviders(<ProfilePage />, {
    me: makeMe({ user: { role: 'TEACHER', googleLinked: true } })
  })
  expect(screen.getByText('Đăng nhập bằng Google')).toBeInTheDocument()
})

it('không hiện Tag Google khi chưa liên kết', () => {
  renderWithProviders(<ProfilePage />, { me: makeMe({ user: { role: 'TEACHER' } }) })
  expect(screen.queryByText('Đăng nhập bằng Google')).toBeNull()
})
