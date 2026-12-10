import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { ClassRowDto, TeacherDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 60_000 })
import { ClassesPage } from '../../src/pages/classes/ClassesPage'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const lan = { id: 't1', fullName: 'Cô Lan' }
const cls: ClassRowDto = {
  id: 'c1',
  name: '10A1',
  deletedAt: null,
  homeroomTeacher: lan,
  monitor: null,
  studentCount: 32,
  monitorName: null,
  homeroomTeacherName: 'Cô Lan'
}
const deleted: ClassRowDto = { ...cls, id: 'c9', name: '9A9', deletedAt: '2026-12-01T00:00:00Z' }
const teachers: TeacherDto[] = [
  { ...lan, email: 'lan@truong.vn' },
  { id: 't2', fullName: 'Cô Hoa', email: 'hoa@truong.vn' }
]
const students = [
  { id: 's1', fullName: 'Lò Văn An' },
  { id: 's2', fullName: 'Vì Thị Bình' }
]
const admin = makeMe({ user: { role: 'ADMIN' } })

const queries: URLSearchParams[] = []
const teacherQueries: string[] = []

function base(items: ClassRowDto[] = [cls], total = items.length) {
  queries.length = 0
  teacherQueries.length = 0
  server.use(
    http.get('*/api/v1/classes/list', ({ request }) => {
      queries.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items, total })
    }),
    http.get('*/api/v1/teachers', ({ request }) => {
      const sp = new URL(request.url).searchParams
      teacherQueries.push(sp.toString())
      return HttpResponse.json(sp.get('homeroomOnly') === 'true' ? [teachers[0]] : teachers)
    }),
    http.get('*/api/v1/classes/c1/students', () => HttpResponse.json(students))
  )
}

it('hiện lớp, GVCN, sĩ số; xóa cần xác nhận và hiện số ảnh hưởng (kể cả 0)', async () => {
  setViewport(1440)
  base()
  let deletes = 0
  server.use(
    http.get('*/api/v1/classes/c1/delete-impact', () =>
      HttpResponse.json({
        students: 35,
        evaluations: 0,
        rooms: 0,
        areas: 0
      })
    ),
    http.delete('*/api/v1/classes/c1', () => {
      deletes++
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  expect(await screen.findByText('10A1')).toBeInTheDocument()
  expect(screen.getByText('32')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Xóa' }))
  expect(
    await screen.findByText('35 học sinh sẽ không đăng nhập được và sẽ nhận email thông báo.')
  ).toBeInTheDocument()
  expect(screen.getByText('0 lần chấm điểm bị ảnh hưởng.')).toBeInTheDocument()
  expect(deletes).toBe(0)
  await user.click(screen.getByRole('button', { name: 'Xóa lớp' }))
  await waitFor(() => expect(deletes).toBe(1))
})

it('lớp đã xóa có nút Mở lại lớp gọi restore', async () => {
  setViewport(1440)
  base([deleted])
  let restored = 0
  server.use(
    http.post('*/api/v1/classes/c9/restore', () => {
      restored++
      return HttpResponse.json(deleted)
    })
  )
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  expect(await screen.findByText('9A9')).toBeInTheDocument()
  expect(screen.getByText('Đã xóa')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Mở lại lớp' }))
  await waitFor(() => expect(restored).toBe(1))
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; link Xuất Excel dùng bộ lọc đã áp dụng', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<ClassesPage />, { me: admin, route: '/lop' })
  await screen.findByText('10A1')
  const before = queries.length
  await user.type(screen.getByRole('textbox', { name: 'Tên lớp' }), '10A')
  expect(queries.length).toBe(before)
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).not.toHaveAttribute(
    'href',
    expect.stringContaining('q=10A')
  )
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(queries.at(-1)?.get('q')).toBe('10A'))
  expect(queries.at(-1)?.get('page')).toBe('1')
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    expect.stringContaining('/api/v1/classes/list/export?')
  )
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    expect.stringContaining('q=10A')
  )
})

it('đổi trang gửi page=2', async () => {
  setViewport(1440)
  base([cls], 40)
  const { user } = renderWithProviders(<ClassesPage />, { me: admin, route: '/lop' })
  await screen.findByText('10A1')
  await user.click(within(await screen.findByTitle('2')).getByText('2'))
  await waitFor(() => expect(queries.at(-1)?.get('page')).toBe('2'))
})

it('Thêm mới mở form và gửi đúng body; trùng tên (409) hiện thông điệp', async () => {
  setViewport(1440)
  base()
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/classes', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(
        { error: { code: 'class_name_taken', message: 'Tên lớp đã tồn tại' } },
        { status: 409 }
      )
    })
  )
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  await screen.findByText('10A1')
  expect(await screen.findByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByRole('textbox', { name: 'Tên lớp' }), '10a1')
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(bodies).toEqual([{ name: '10a1', homeroomTeacherId: null }]))
  expect(await screen.findByText('Tên lớp đã tồn tại')).toBeInTheDocument()
})

function mockEditCalls() {
  const calls: string[] = []
  server.use(
    http.patch('*/api/v1/classes/c1', async ({ request }) => {
      calls.push('PATCH ' + JSON.stringify(await request.json()))
      return HttpResponse.json(cls)
    }),
    http.put('*/api/v1/classes/c1/homeroom', async ({ request }) => {
      calls.push('HOMEROOM ' + JSON.stringify(await request.json()))
      return HttpResponse.json(cls)
    }),
    http.put('*/api/v1/classes/c1/monitor', async ({ request }) => {
      calls.push('MONITOR ' + JSON.stringify(await request.json()))
      return HttpResponse.json(cls)
    })
  )
  return calls
}

async function openEdit() {
  setViewport(1440)
  base()
  const calls = mockEditCalls()
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  const dialog = await screen.findByRole('dialog')
  return { user, dialog, calls }
}

it('Sửa: đổi tên gọi PATCH', async () => {
  const { user, dialog, calls } = await openEdit()
  const name = within(dialog).getByRole('textbox', { name: 'Tên lớp' })
  await user.clear(name)
  await user.type(name, '10B1')
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(calls).toEqual(['PATCH {"name":"10B1"}']))
})

it('Sửa: đổi GVCN gọi PUT homeroom', async () => {
  const { user, dialog, calls } = await openEdit()
  await user.click(within(dialog).getByRole('combobox', { name: 'GVCN' }))
  await user.click(await screen.findByTitle('Cô Hoa'))
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(calls).toEqual(['HOMEROOM {"teacherId":"t2"}']))
})

it('Sửa: đổi lớp trưởng gọi PUT monitor', async () => {
  const { user, dialog, calls } = await openEdit()
  await user.click(within(dialog).getByRole('combobox', { name: 'Lớp trưởng' }))
  await user.click(await screen.findByTitle('Vì Thị Bình'))
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(calls).toEqual(['MONITOR {"studentId":"s2"}']))
})

it('nút Học sinh mở danh sách học sinh của lớp', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('button', { name: 'Học sinh' }))
  expect(await screen.findByText('1. Lò Văn An')).toBeInTheDocument()
})

it('viewport 375 hiện thẻ', async () => {
  setViewport(375)
  base()
  renderWithProviders(<ClassesPage />, { me: admin })
  expect(await screen.findByText('10A1')).toBeInTheDocument()
  expect(document.querySelector('.ant-card .ant-card')).not.toBeNull()
  expect(document.querySelector('table')).toBeNull()
})

it('GVCN: chỉ sửa lớp trưởng; không có Thêm mới/Xóa/GVCN và không tải danh sách GV', async () => {
  setViewport(1440)
  base()
  let teachersCalled = 0
  server.use(
    http.get('*/api/v1/teachers', () => {
      teachersCalled++
      return HttpResponse.json(teachers)
    })
  )
  const { user } = renderWithProviders(<ClassesPage />, {
    me: makeMe({
      user: { role: 'HOMEROOM_TEACHER' },
      homeroomClasses: [{ id: 'c1', name: '10A1' }]
    }),
    route: '/lop'
  })
  expect(await screen.findByText('10A1')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Thêm mới/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Xóa' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).queryByRole('textbox', { name: 'Tên lớp' })).toBeNull()
  expect(within(dialog).queryByRole('combobox', { name: 'GVCN' })).toBeNull()
  expect(within(dialog).getByRole('combobox', { name: 'Lớp trưởng' })).toBeInTheDocument()
  expect(teachersCalled).toBe(0)
})

it('người không có quyền bị chuyển về /', async () => {
  setViewport(1440)
  base()
  const { router } = renderWithProviders(<ClassesPage />, {
    me: makeMe({ user: { role: 'STUDENT' } }),
    route: '/lop'
  })
  await waitFor(() => expect(router.state.location.pathname).not.toBe('/lop'))
})

it('form lớp lấy GVCN từ /teachers?homeroomEligible=true', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  expect(teacherQueries).toContain('homeroomEligible=true')
})

const topDialog = () => within(screen.getAllByRole('dialog').at(-1) as HTMLElement)
const drawer = () => within(screen.getAllByRole('dialog')[0] as HTMLElement)

const profile = {
  userId: 's1',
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

it('GVCN lớp: bấm tên HS mở hồ sơ, Sửa lưu PUT; có Nhập/Xuất Excel hồ sơ', async () => {
  setViewport(1440)
  base()
  let put: unknown
  server.use(
    http.get('*/api/v1/students/s1/profile', () => HttpResponse.json(profile)),
    http.put('*/api/v1/students/s1/profile', async ({ request }) => {
      put = await request.json()
      return HttpResponse.json({ ...profile, parentPhone: '0987654321' })
    })
  )
  const { user } = renderWithProviders(<ClassesPage />, {
    me: makeMe({
      user: { role: 'HOMEROOM_TEACHER' },
      homeroomClasses: [{ id: 'c1', name: '10A1' }]
    })
  })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('button', { name: 'Học sinh' }))
  expect(await drawer().findByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    '/api/v1/classes/c1/students/export'
  )
  expect(drawer().getByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: '1. Lò Văn An' }))
  expect(await screen.findByText('05/03/2012')).toBeInTheDocument()
  expect(screen.getByText('Thái')).toBeInTheDocument()
  await user.click(await topDialog().findByRole('button', { name: 'Sửa' }))
  const phone = await screen.findByLabelText('SĐT phụ huynh')
  await user.clear(phone)
  await user.type(phone, '0987654321')
  await user.click(topDialog().getByRole('button', { name: 'Lưu' }))
  await waitFor(() =>
    expect(put).toEqual({
      gender: 'MALE',
      dateOfBirth: '2012-03-05',
      ethnicity: 'Thái',
      nationalId: '022012345678',
      phone: '',
      parentPhone: '0987654321'
    })
  )
})

it('CCCD trùng (409 national_id_taken) báo ở ô CCCD', async () => {
  setViewport(1440)
  base()
  server.use(
    http.get('*/api/v1/students/s1/profile', () => HttpResponse.json(profile)),
    http.put('*/api/v1/students/s1/profile', () =>
      HttpResponse.json(
        { error: { code: 'national_id_taken', message: 'CCCD đã dùng' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<ClassesPage />, { me: admin })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('button', { name: 'Học sinh' }))
  await user.click(await screen.findByRole('button', { name: '1. Lò Văn An' }))
  await user.click(await topDialog().findByRole('button', { name: 'Sửa' }))
  await user.click(topDialog().getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Số CCCD đã được dùng cho học sinh khác')).toBeInTheDocument()
})

it('GVCN lớp khác: tên HS không bấm được, không có Nhập/Xuất hồ sơ', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<ClassesPage />, {
    me: makeMe({
      user: { role: 'HOMEROOM_TEACHER' },
      homeroomClasses: [{ id: 'c2', name: '10A2' }]
    })
  })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('button', { name: 'Học sinh' }))
  expect(await screen.findByText('1. Lò Văn An')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '1. Lò Văn An' })).toBeNull()
  expect(drawer().queryByRole('link', { name: /Xuất Excel/ })).toBeNull()
})

it('ô tìm Giáo viên chủ nhiệm chỉ liệt kê GV đang chủ nhiệm; form lớp vẫn chọn mọi GV (D-100)', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<ClassesPage />, { me: admin, route: '/lop' })
  await screen.findByText('10A1')
  await user.click(screen.getByRole('combobox', { name: 'Giáo viên chủ nhiệm' }))
  expect(await screen.findByTitle('Cô Lan')).toBeInTheDocument()
  expect(screen.queryByTitle('Cô Hoa')).toBeNull()
})
