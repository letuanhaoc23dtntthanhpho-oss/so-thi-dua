import { http, HttpResponse } from 'msw'
import { configure, screen, waitFor, within } from '@testing-library/react'
import type { DepartmentMemberDto, TeacherDto } from '@sotd/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { MyDepartmentTab } from '../../src/pages/manage/MyDepartmentTab'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 8000 })

const me = makeMe({ user: { role: 'TEACHER' }, capabilities: { manageDepartment: true } })
const members: DepartmentMemberDto[] = [
  { id: 'tt1', fullName: 'Hoàng Thị Trưởng', email: 'tt1@truong.vn', isLeader: true },
  { id: 'gv1', fullName: 'Vì Văn Viên', email: 'gv1@truong.vn', isLeader: false }
]
const teachers: TeacherDto[] = [
  { id: 'c', fullName: 'Lê Văn C', email: 'c@truong.vn', department: null }
]
let urls: URL[] = []
let teacherUrls: URL[] = []
const handlers = (total = 2) => [
  http.get('*/api/v1/departments/mine/members', ({ request }) => {
    urls.push(new URL(request.url))
    return HttpResponse.json({ items: members, total, departmentId: 'd1' })
  }),
  http.get('*/api/v1/teachers', ({ request }) => {
    teacherUrls.push(new URL(request.url))
    return HttpResponse.json(teachers)
  })
]

beforeEach(() => {
  urls = []
  teacherUrls = []
  setViewport(1440)
})

it('Tag Tổ trưởng, không có nút bỏ ở dòng trưởng', async () => {
  server.use(...handlers())
  renderWithProviders(<MyDepartmentTab />, { me })
  expect(await screen.findByText('Tổ trưởng')).toBeInTheDocument()
  const leaderRow = screen.getByText('Hoàng Thị Trưởng').closest('tr')!
  expect(within(leaderRow).queryByRole('button', { name: 'Bỏ khỏi Tổ' })).toBeNull()
  const row = screen.getByText('Vì Văn Viên').closest('tr')!
  expect(within(row).getByRole('button', { name: 'Bỏ khỏi Tổ' })).toBeInTheDocument()
})

it('lọc chỉ gửi khi Tìm kiếm; đổi trang page=2; Xuất Excel theo bộ lọc đã áp dụng', async () => {
  server.use(...handlers(40))
  const { user } = renderWithProviders(<MyDepartmentTab />, { me })
  await screen.findByText('Vì Văn Viên')
  const n = urls.length
  await user.type(screen.getByLabelText('Họ tên / email'), 'viên')
  expect(urls).toHaveLength(n)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(urls[urls.length - 1]!.searchParams.get('q')).toBe('viên'))
  await user.type(screen.getByLabelText('Họ tên / email'), 'x')
  const href = screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')!
  expect(href).toContain('/api/v1/departments/mine/members/export?')
  expect(decodeURIComponent(href)).toContain('q=viên')
  expect(decodeURIComponent(href)).not.toContain('viênx')
  await user.click(await screen.findByRole('button', { name: 'Trang 2' }))
  await waitFor(() => expect(urls[urls.length - 1]!.searchParams.get('page')).toBe('2'))
})

it('Thêm mới mở form, chọn GV chưa có Tổ và gửi { userId }', async () => {
  let body: unknown
  server.use(
    ...handlers(),
    http.post('*/api/v1/departments/d1/members', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({}, { status: 201 })
    })
  )
  const { user } = renderWithProviders(<MyDepartmentTab />, { me })
  await screen.findByText('Hoàng Thị Trưởng')
  expect(await screen.findByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  await user.click(await screen.findByRole('combobox', { name: 'Giáo viên' }))
  await user.click(await screen.findByText('Lê Văn C — c@truong.vn'))
  expect(teacherUrls.some((u) => u.searchParams.get('department') === 'none')).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(body).toEqual({ userId: 'c' }))
})

it('409 teacher_in_other_department hiện thông điệp trong form', async () => {
  server.use(
    ...handlers(),
    http.post('*/api/v1/departments/d1/members', () =>
      HttpResponse.json(
        { error: { code: 'teacher_in_other_department', message: 'Giáo viên đang ở Tổ Toán' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<MyDepartmentTab />, { me })
  await screen.findByText('Hoàng Thị Trưởng')
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  await user.click(await screen.findByRole('combobox', { name: 'Giáo viên' }))
  await user.click(await screen.findByText('Lê Văn C — c@truong.vn'))
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Giáo viên đang ở Tổ Toán')).toBeInTheDocument()
})

it('màn hẹp (375): thẻ, bỏ thành viên qua xác nhận gọi DELETE', async () => {
  setViewport(375)
  let deleted = 0
  server.use(
    ...handlers(),
    http.delete('*/api/v1/departments/d1/members/gv1', () => {
      deleted++
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user, container } = renderWithProviders(<MyDepartmentTab />, { me })
  await user.click(await screen.findByRole('button', { name: 'Bỏ khỏi Tổ' }))
  expect(deleted).toBe(0)
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(deleted).toBe(1))
  expect(container.querySelector('.ant-table')).toBeNull()
})
