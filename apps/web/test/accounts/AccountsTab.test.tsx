import { http, HttpResponse } from 'msw'
import { configure, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import type { AdminUserDto } from '@sotd/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { AccountsTab } from '../../src/pages/manage/accounts/AccountsTab'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

// antd Select/Modal trong jsdom chậm khi máy bận
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 8000 })

const base: AdminUserDto = {
  id: 's1',
  fullName: 'Lò Văn An',
  email: 'an@truong.vn',
  role: 'STUDENT',
  status: 'ACTIVE',
  classId: 'c1',
  className: '10A1',
  isRedFlag: false,
  lockedAt: null,
  deletedAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  googleLinked: false,
  hasPassword: true
}
const rows: AdminUserDto[] = [
  base,
  {
    ...base,
    id: 't1',
    fullName: 'Cô Lan',
    email: 'lan@truong.vn',
    role: 'TEACHER',
    classId: null,
    className: null
  },
  {
    ...base,
    id: 'a1',
    fullName: 'Quản Trị',
    email: 'qt@truong.vn',
    role: 'ADMIN',
    classId: null,
    className: null
  }
]
const classes = [
  { id: 'c1', name: '10A1', deletedAt: null, homeroomTeacher: null, monitor: null, studentCount: 3 }
]

const principal = makeMe({ user: { id: 'hp', role: 'PRINCIPAL', fullName: 'Hiệu Trưởng' } })
const admin = makeMe({ user: { id: 'ad0', role: 'ADMIN', fullName: 'Admin Gốc' } })

let urls: URL[] = []
function useList(items: AdminUserDto[] = rows, total = items.length) {
  server.use(
    http.get('*/api/v1/admin/users', ({ request }) => {
      urls.push(new URL(request.url))
      return HttpResponse.json({ items, total })
    }),
    http.get('*/api/v1/classes', () => HttpResponse.json(classes))
  )
}
const rowOf = (name: string) => within(screen.getByText(name).closest('tr') as HTMLElement)

async function pick(user: UserEvent, combo: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: combo }))
  const el = await waitFor(() => {
    const found = document.querySelector(`.ant-select-item-option[title="${option}"]`)
    if (!found) throw new Error('no option ' + option)
    return found
  })
  await user.click(el)
}

beforeEach(() => {
  urls = []
  setViewport(1440)
})

async function search(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
}

it('hiện bảng có STT, nhãn vai trò, lớp; bộ lọc chỉ gửi khi bấm Tìm kiếm', async () => {
  useList(rows, 45)
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  expect(await screen.findByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByText('10A1')).toBeInTheDocument()
  expect(rowOf('Quản Trị').getByText('Quản trị viên')).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'STT' })).toBeInTheDocument()
  expect(screen.getByText('Tổng số dòng 45')).toBeInTheDocument()
  expect(urls[0]!.searchParams.get('pageSize')).toBe('15')

  const before = urls.length
  await user.type(screen.getByLabelText('Họ tên / email'), 'an')
  await pick(user, 'Vai trò', 'Giáo viên')
  await pick(user, 'Trạng thái', 'Bị khóa')
  expect(urls).toHaveLength(before) // chưa bấm Tìm kiếm ⇒ chưa gọi
  await search(user)
  await waitFor(() => {
    const last = urls[urls.length - 1]!
    expect(last.searchParams.get('q')).toBe('an')
    expect(last.searchParams.get('role')).toBe('TEACHER')
    expect(last.searchParams.get('status')).toBe('LOCKED')
    expect(last.searchParams.get('page')).toBe('1')
  })
})

it('đổi trang gửi page=2 và giữ bộ lọc đã áp dụng; Xuất Excel dùng bộ lọc đã áp dụng, không phải ô đang gõ', async () => {
  useList(rows, 45)
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Lò Văn An')
  await pick(user, 'Lớp', '10A1')
  await search(user)
  await waitFor(() => expect(urls.some((u) => u.searchParams.get('classId') === 'c1')).toBe(true))
  await user.type(screen.getByLabelText('Họ tên / email'), 'gõ dở')
  const href = screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')!
  expect(href).toContain('/api/v1/admin/users/export?')
  expect(href).toContain('classId=c1')
  expect(href).not.toContain('q=')
  expect(href).not.toContain('page')
  await user.click(await screen.findByRole('button', { name: 'Trang 2' }))
  await waitFor(() => {
    const last = urls[urls.length - 1]!
    expect(last.searchParams.get('page')).toBe('2')
    expect(last.searchParams.get('classId')).toBe('c1')
    expect(last.searchParams.get('q')).toBeNull()
  })
})

it('Nhập lại xóa bộ lọc đã áp dụng', async () => {
  useList()
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Lò Văn An')
  await user.type(screen.getByLabelText('Họ tên / email'), 'an')
  await search(user)
  await waitFor(() => expect(urls.some((u) => u.searchParams.get('q') === 'an')).toBe(true))
  await user.click(screen.getByRole('button', { name: 'Nhập lại' }))
  // kết quả đã có trong cache (staleTime vô hạn) nên kiểm bằng bộ lọc đã áp dụng: link Xuất Excel
  await waitFor(() =>
    expect(screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')).not.toContain(
      'q='
    )
  )
  expect(screen.getByLabelText('Họ tên / email')).toHaveValue('')
})

it('Mở khóa và Khôi phục thực hiện ngay, không hỏi', async () => {
  const locked = { ...rows[1]!, lockedAt: '2026-12-05T00:00:00Z' }
  const deleted = { ...rows[0]!, deletedAt: '2026-12-06T00:00:00Z' }
  useList([locked, deleted])
  const calls: string[] = []
  server.use(
    http.post('*/api/v1/admin/users/t1/unlock', () => {
      calls.push('unlock')
      return HttpResponse.json({})
    }),
    http.post('*/api/v1/admin/users/s1/restore', () => {
      calls.push('restore')
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  expect(rowOf('Cô Lan').getByText('Bị khóa')).toBeInTheDocument()
  expect(rowOf('Lò Văn An').getByText('Đã xóa')).toBeInTheDocument()
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Mở khóa' }))
  await user.click(rowOf('Lò Văn An').getByRole('button', { name: 'Khôi phục' }))
  await waitFor(() => expect(calls).toEqual(['unlock', 'restore']))
})

it('Khóa hỏi xác nhận rồi gọi lock đúng 1 lần; hủy thì không gọi', async () => {
  useList()
  let calls = 0
  server.use(
    http.post('*/api/v1/admin/users/t1/lock', () => {
      calls++
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Khóa' }))
  expect(await screen.findByText(/Người này sẽ bị đăng xuất/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(calls).toBe(0)
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Khóa' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(calls).toBe(1))
})

it('Xóa hỏi xác nhận rồi gọi DELETE; hủy thì không gọi', async () => {
  useList()
  let calls = 0
  server.use(
    http.delete('*/api/v1/admin/users/t1', () => {
      calls++
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Xóa' }))
  expect(await screen.findByText(/Các chức vụ|\(GVCN, Lớp trưởng\) sẽ bị gỡ\./)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(calls).toBe(0)
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Xóa' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(calls).toBe(1))
})

it('Sửa: đổi vai trò sang Phó hiệu trưởng gửi { role }', async () => {
  useList()
  let body: unknown
  server.use(
    http.put('*/api/v1/admin/users/t1/role', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Sửa' }))
  await pick(user, 'Vai trò mới', 'Phó hiệu trưởng')
  expect(
    await screen.findByText(
      'Đổi vai trò của Cô Lan từ Giáo viên sang Phó hiệu trưởng? Các chức vụ hiện có (GVCN, Lớp trưởng) sẽ bị gỡ.'
    )
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(body).toEqual({ role: 'VICE_PRINCIPAL' }))
})

it('Hạ vai trò GVCN đang chủ nhiệm 2 lớp: hộp xác nhận nêu tên 2 lớp, gửi role và báo lớp đã gỡ', async () => {
  useList([
    {
      ...base,
      id: 'h1',
      fullName: 'Cô Mai',
      role: 'HOMEROOM_TEACHER',
      classId: null,
      className: null
    }
  ])
  server.use(
    http.get('*/api/v1/classes', () =>
      HttpResponse.json([
        { id: 'c1', name: '10A1', homeroomTeacher: { id: 'h1', fullName: 'Cô Mai' } },
        { id: 'c2', name: '11B2', homeroomTeacher: { id: 'h1', fullName: 'Cô Mai' } },
        { id: 'c3', name: '12C3', homeroomTeacher: null }
      ])
    )
  )
  let body: unknown
  server.use(
    http.put('*/api/v1/admin/users/h1/role', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ releasedClasses: ['10A1', '11B2'] })
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Mai')
  await user.click(rowOf('Cô Mai').getByRole('button', { name: 'Sửa' }))
  await pick(user, 'Vai trò mới', 'Giáo viên')
  expect(await screen.findByText(/đang chủ nhiệm lớp 10A1, 11B2/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(body).toEqual({ role: 'TEACHER' }))
  expect(await screen.findByText('Đã gỡ khỏi chủ nhiệm lớp 10A1, 11B2')).toBeInTheDocument()
})

it('Sửa sang Học sinh bắt buộc chọn lớp', async () => {
  useList()
  let body: unknown
  server.use(
    http.put('*/api/v1/admin/users/t1/role', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Sửa' }))
  await pick(user, 'Vai trò mới', 'Học sinh')
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  expect(await screen.findByText('Vai trò Học sinh cần chọn lớp')).toBeInTheDocument()
  expect(body).toBeUndefined()
  await pick(user, 'Lớp của học sinh', '10A1')
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(body).toEqual({ role: 'STUDENT', classId: 'c1' }))
})

it('PRINCIPAL: không có vai trò Quản trị viên, nút dòng ADMIN bị khóa; dòng của mình không có nút', async () => {
  useList([
    ...rows,
    {
      ...base,
      id: 'hp',
      fullName: 'Hiệu Trưởng',
      role: 'PRINCIPAL',
      classId: null,
      className: null
    }
  ])
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Sửa' }))
  await user.click(screen.getByRole('combobox', { name: 'Vai trò mới' }))
  await screen.findByTitle('Phó hiệu trưởng')
  expect(document.querySelector('.ant-select-item-option[title="Quản trị viên"]')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Hủy' }))

  const adminRow = rowOf('Quản Trị')
  for (const name of ['Sửa', 'Khóa', 'Xóa']) {
    expect(adminRow.getByRole('button', { name })).toBeDisabled()
  }
  expect(rowOf('Hiệu Trưởng').queryAllByRole('button')).toHaveLength(0)
})

it('ADMIN: có vai trò Quản trị viên, nút dòng ADMIN khác bật', async () => {
  useList()
  const { user } = renderWithProviders(<AccountsTab />, { me: admin })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Sửa' }))
  await user.click(screen.getByRole('combobox', { name: 'Vai trò mới' }))
  await waitFor(() =>
    expect(document.querySelector('.ant-select-item-option[title="Quản trị viên"]')).not.toBeNull()
  )
  await user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(rowOf('Quản Trị').getByRole('button', { name: 'Khóa' })).toBeEnabled()
})

it('lỗi 409 last_admin hiện thông điệp máy chủ', async () => {
  useList()
  server.use(
    http.post('*/api/v1/admin/users/a1/lock', () =>
      HttpResponse.json(
        { error: { code: 'last_admin', message: 'Phải còn ít nhất một Quản trị viên' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: admin })
  await screen.findByText('Quản Trị')
  await user.click(rowOf('Quản Trị').getByRole('button', { name: 'Khóa' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  expect(await screen.findByText('Phải còn ít nhất một Quản trị viên')).toBeInTheDocument()
  expect(screen.getByText('Quản Trị')).toBeInTheDocument()
})

it('màn hẹp (375) hiện thẻ với nút thao tác, không có bảng', async () => {
  setViewport(375)
  useList()
  const { container } = renderWithProviders(<AccountsTab />, { me: principal })
  expect(await screen.findByText('Cô Lan')).toBeInTheDocument()
  expect(container.querySelector('.ant-table')).toBeNull()
  expect(screen.getAllByRole('button', { name: 'Sửa' }).length).toBeGreaterThan(0)
})

it('bộ lọc vai trò có Bảo vệ', async () => {
  useList()
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await pick(user, 'Vai trò', 'Bảo vệ')
  await search(user)
  await waitFor(() => expect(urls.some((u) => u.searchParams.get('role') === 'GUARD')).toBe(true))
})

it('bộ lọc vai trò có Giáo viên chủ nhiệm', async () => {
  useList()
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await pick(user, 'Vai trò', 'Giáo viên chủ nhiệm')
  await search(user)
  await waitFor(() =>
    expect(urls.some((u) => u.searchParams.get('role') === 'HOMEROOM_TEACHER')).toBe(true)
  )
})

it('Phó hiệu trưởng sửa vai trò GV: có lựa chọn Bảo vệ', async () => {
  useList()
  const vice = makeMe({ user: { id: 'vp', role: 'VICE_PRINCIPAL', fullName: 'Phó HT' } })
  const { user } = renderWithProviders(<AccountsTab />, { me: vice })
  await screen.findByText('Cô Lan')
  await user.click(rowOf('Cô Lan').getByRole('button', { name: 'Sửa' }))
  await user.click(screen.getByRole('combobox', { name: 'Vai trò mới' }))
  await waitFor(() =>
    expect(document.querySelector('.ant-select-item-option[title="Bảo vệ"]')).not.toBeNull()
  )
})

it('Đặt lại mật khẩu: xác nhận rồi hiện mật khẩu tạm một lần; ẩn ở dòng ADMIN khi là PRINCIPAL', async () => {
  useList([
    ...rows,
    { ...base, id: 'ad0', fullName: 'Admin Gốc', role: 'ADMIN', classId: null, className: null }
  ])
  let calls = 0
  server.use(
    http.post('*/api/v1/admin/users/s1/reset-password', () => {
      calls++
      return HttpResponse.json({ temporaryPassword: 'Ab3dEf7hJk' })
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: admin })
  await screen.findByText('Lò Văn An')
  await user.click(rowOf('Lò Văn An').getByRole('button', { name: 'Đặt lại mật khẩu' }))
  expect(
    await screen.findByText(
      'Đặt lại mật khẩu cho Lò Văn An? Người này sẽ bị đăng xuất khỏi mọi thiết bị.'
    )
  ).toBeInTheDocument()
  expect(calls).toBe(0)
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  expect(await screen.findByText('Ab3dEf7hJk')).toBeInTheDocument()
  expect(screen.getByText('Mật khẩu tạm thời')).toBeInTheDocument()
  expect(screen.getByText(/Mật khẩu chỉ hiện một lần/)).toBeInTheDocument()
  expect(calls).toBe(1)
})

it('PRINCIPAL không thấy nút Đặt lại mật khẩu ở dòng ADMIN', async () => {
  useList()
  renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Quản Trị')
  expect(rowOf('Quản Trị').queryByRole('button', { name: 'Đặt lại mật khẩu' })).toBeNull()
  expect(rowOf('Cô Lan').getByRole('button', { name: 'Đặt lại mật khẩu' })).toBeInTheDocument()
})

const gOnly = {
  ...base,
  id: 'g1',
  fullName: 'Gờ Gồ',
  email: 'go@truong.vn',
  googleLinked: true,
  hasPassword: false
}
const gBoth = {
  ...base,
  id: 'g2',
  fullName: 'Cả Hai',
  email: 'hai@truong.vn',
  googleLinked: true,
  hasPassword: true
}

it('bộ lọc Trạng thái không có lựa chọn "Chưa xác minh email"', async () => {
  useList([])
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await user.click(await screen.findByRole('combobox', { name: 'Trạng thái' }))
  await waitFor(() =>
    expect(document.querySelector('.ant-select-item-option[title="Bị khóa"]')).not.toBeNull()
  )
  expect(document.querySelector('.ant-select-item-option[title="Chưa xác minh email"]')).toBeNull()
})

it('Tag Google khi googleLinked; Gỡ liên kết chỉ hiện ở tài khoản liên kết', async () => {
  useList([base, gOnly])
  renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Gờ Gồ')
  expect(rowOf('Gờ Gồ').getByText('Google')).toBeInTheDocument()
  expect(rowOf('Gờ Gồ').getByRole('button', { name: 'Gỡ liên kết Google' })).toBeInTheDocument()
  expect(rowOf('Lò Văn An').queryByText('Google')).toBeNull()
  expect(rowOf('Lò Văn An').queryByRole('button', { name: 'Gỡ liên kết Google' })).toBeNull()
})

it('ẩn Đặt lại mật khẩu khi googleLinked && !hasPassword; vẫn hiện khi có mật khẩu', async () => {
  useList([gOnly, gBoth])
  renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Gờ Gồ')
  expect(rowOf('Gờ Gồ').queryByRole('button', { name: 'Đặt lại mật khẩu' })).toBeNull()
  expect(rowOf('Cả Hai').getByRole('button', { name: 'Đặt lại mật khẩu' })).toBeInTheDocument()
})

it('Gỡ liên kết Google: hỏi xác nhận, hủy thì không gọi, đồng ý gọi POST và tải lại danh sách', async () => {
  useList([gOnly])
  let calls = 0
  server.use(
    http.post('*/api/v1/admin/users/g1/unlink-google', () => {
      calls++
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Gờ Gồ')
  const before = urls.length
  await user.click(rowOf('Gờ Gồ').getByRole('button', { name: 'Gỡ liên kết Google' }))
  expect(
    await screen.findByText(
      'Bỏ liên kết với tài khoản Google hiện tại? Lần đăng nhập Google tiếp theo bằng email này sẽ tự liên kết lại. Muốn chặn truy cập, hãy Khóa tài khoản.'
    )
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(calls).toBe(0)
  await user.click(rowOf('Gờ Gồ').getByRole('button', { name: 'Gỡ liên kết Google' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(calls).toBe(1))
  await waitFor(() => expect(urls.length).toBeGreaterThan(before))
})

it('bộ lọc Chỉ tài khoản Google gửi google=true', async () => {
  useList()
  const { user } = renderWithProviders(<AccountsTab />, { me: principal })
  await screen.findByText('Cô Lan')
  await pick(user, 'Đăng nhập Google', 'Chỉ tài khoản Google')
  await search(user)
  await waitFor(() => expect(urls.some((u) => u.searchParams.get('google') === 'true')).toBe(true))
})
