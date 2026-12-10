import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ProfilePage } from '../../src/pages/account/ProfilePage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

it('học sinh: thông tin chỉ đọc và nút Thay đổi thông tin', () => {
  renderWithProviders(<ProfilePage />, { me: makeMe() })
  expect(screen.getByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByText('an@truong.vn')).toBeInTheDocument()
  expect(screen.getByText('10A1')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Thay đổi thông tin' })).toHaveAttribute(
    'href',
    '/tai-khoan/chinh-sua'
  )
})

it('GV chưa có Tổ: hiện "Chưa có tổ"; GVCN và Cờ đỏ hiện chức vụ', () => {
  renderWithProviders(<ProfilePage />, {
    me: makeMe({
      user: { role: 'TEACHER', isDisciplineTeacher: true },
      department: null,
      homeroomClasses: [{ id: 'c1', name: '10A1' }]
    })
  })
  expect(screen.getByText('Chưa có tổ')).toBeInTheDocument()
  expect(screen.getByText(/GVCN lớp 10A1/)).toBeInTheDocument()
  expect(screen.getByText(/GV phụ trách nề nếp/)).toBeInTheDocument()
})
