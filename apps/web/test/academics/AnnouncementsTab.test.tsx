import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AnnouncementDto } from '@sotd/shared'
import { AnnouncementsTab } from '../../src/pages/academics/announcements/AnnouncementsTab'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

function ann(o: Partial<AnnouncementDto>): AnnouncementDto {
  return {
    id: 'a1',
    title: 'Họp phụ huynh',
    body: 'Nội dung A',
    priority: 'NORMAL',
    pinned: false,
    classId: null,
    className: null,
    authorName: 'Cô Hoa',
    read: true,
    canEdit: false,
    attachments: [],
    createdAt: '2026-12-09T01:00:00Z',
    updatedAt: '2026-12-09T01:00:00Z',
    ...o
  }
}

vi.setConfig({ testTimeout: 60_000 })

let unreadCount = 1
let readAlls = 0
let reads: string[] = []
let listUrls: URL[] = []
let writes: { method: string; url: string; body: unknown }[] = []
let createFail = false

beforeEach(() => {
  unreadCount = 1
  readAlls = 0
  reads = []
  listUrls = []
  writes = []
  createFail = false
  setViewport(1440)
  server.use(
    // Hộp xem lấy theo id; các ca ở đây chỉ kiểm dữ liệu từ danh sách.
    http.get('*/api/v1/announcements/:id', () =>
      HttpResponse.json({ error: { code: 'not_found', message: 'x' } }, { status: 404 })
    ),
    http.get('*/api/v1/announcements', ({ request }) => {
      listUrls.push(new URL(request.url))
      return HttpResponse.json({
        items: [
          ann({ id: 'a1', pinned: true, priority: 'URGENT', read: false, title: 'Khẩn cấp' }),
          ann({
            id: 'a2',
            classId: 'c1',
            className: '10A1',
            canEdit: true,
            title: 'Mang sách cũ',
            body: 'Dòng 1\nDòng 2'
          })
        ],
        total: 2,
        unreadCount
      })
    }),
    http.post('*/api/v1/announcements/read-all', () => {
      readAlls++
      return HttpResponse.json({ ok: true })
    }),
    http.post('*/api/v1/announcements/:id/read', ({ params }) => {
      reads.push(String(params.id))
      return new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/v1/announcements', async ({ request }) => {
      writes.push({ method: 'POST', url: request.url, body: await request.json() })
      if (createFail)
        return HttpResponse.json(
          { error: { code: 'forbidden', message: 'Chỉ Quản lý được đăng thông báo cả trường' } },
          { status: 403 }
        )
      return HttpResponse.json(ann({ id: 'new' }), { status: 201 })
    }),
    http.patch('*/api/v1/announcements/:id', async ({ request }) => {
      writes.push({ method: 'PATCH', url: request.url, body: await request.json() })
      return HttpResponse.json(ann({ id: 'a2' }))
    }),
    http.delete('*/api/v1/announcements/:id', ({ request }) => {
      writes.push({ method: 'DELETE', url: request.url, body: null })
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('*/api/v1/classes', () =>
      HttpResponse.json([{ id: 'c1', name: '10A1', grade: 10, homeroomTeacherId: null }])
    )
  )
})
const teacher = () =>
  makeMe({ user: { role: 'TEACHER', classId: null, className: null }, homeroomClasses: [] })
const manager = () =>
  makeMe({ user: { role: 'PRINCIPAL', classId: null, className: null }, homeroomClasses: [] })

it('HS: bảng, Mới còn, không có nút quản lý, không tự đánh dấu đã đọc', async () => {
  renderWithProviders(<AnnouncementsTab />, { me: makeMe() })
  expect(await screen.findByText('Khẩn cấp')).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'STT' })).toBeInTheDocument()
  expect(screen.getByText('Khẩn')).toBeInTheDocument()
  expect(screen.getByText('Mới')).toBeInTheDocument()
  expect(screen.getByText('Cả trường')).toBeInTheDocument()
  expect(screen.getByText('Lớp 10A1')).toBeInTheDocument()
  expect(listUrls[0]?.search).toBe('?page=1&pageSize=15')
  await new Promise((r) => setTimeout(r, 100))
  expect(readAlls).toBe(0)
  expect(reads).toEqual([])
  expect(screen.queryByRole('button', { name: /Tạo thông báo/ })).toBeNull()
  expect(screen.queryByRole('link', { name: /Xuất Excel/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Sửa' })).toBeNull()
})

it('Xem mở nội dung và đánh dấu đã đọc thông báo chưa đọc', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: makeMe() })
  await screen.findByText('Khẩn cấp')
  await user.click(screen.getAllByRole('button', { name: 'Xem' })[0]!)
  expect(await screen.findByText('Nội dung A')).toBeInTheDocument()
  await waitFor(() => expect(reads).toEqual(['a1']))
})

it('Đánh dấu đã đọc tất cả khi còn chưa đọc', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: makeMe() })
  await user.click(await screen.findByRole('button', { name: 'Đánh dấu đã đọc tất cả' }))
  await waitFor(() => expect(readAlls).toBe(1))
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; link xuất Excel theo bộ lọc đã áp dụng', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await screen.findByText('Khẩn cấp')
  const link = () => screen.getByRole('link', { name: /Xuất Excel/ })
  expect(link()).toHaveAttribute('href', '/api/v1/announcements/export')
  await user.type(screen.getByLabelText('Tiêu đề / nội dung'), 'họp')
  await new Promise((r) => setTimeout(r, 50))
  expect(listUrls.some((u) => u.searchParams.has('q'))).toBe(false)
  expect(link()).toHaveAttribute('href', '/api/v1/announcements/export')
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(listUrls.some((u) => u.searchParams.get('q') === 'họp')).toBe(true))
  expect(link().getAttribute('href')).toBe('/api/v1/announcements/export?q=h%E1%BB%8Dp')
})
it('GV thường: không có Cả trường, kiểm tra, đăng một lớp, chữ 3 tháng', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: teacher() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  expect(screen.queryByText('Cả trường', { selector: '.ant-radio-wrapper *' })).toBeNull()
  expect(
    screen.getByText('Thông báo tự động bị xóa sau 3 tháng (kể cả bài ghim).')
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  expect(await screen.findByText('Vui lòng nhập tiêu đề')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Tiêu đề'), 'Mang sách')
  await user.type(screen.getByLabelText('Nội dung'), 'Mang sách Toán')
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  expect(await screen.findByText('Vui lòng chọn lớp')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Lớp'))
  await user.click(await screen.findByTitle('10A1'))
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  expect(await screen.findByText('Đã đăng thông báo')).toBeInTheDocument()
  expect(writes[0]?.body).toEqual({
    title: 'Mang sách',
    body: 'Mang sách Toán',
    priority: 'NORMAL',
    pinned: false,
    classId: 'c1'
  })
})

it('Quản lý: Cả trường mặc định, ghim, khẩn', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  expect(screen.getByRole('radio', { name: 'Cả trường' })).toBeChecked()
  await user.type(screen.getByLabelText('Tiêu đề'), 'T')
  await user.type(screen.getByLabelText('Nội dung'), 'N')
  await user.click(screen.getByLabelText('Ghim'))
  await user.click(screen.getByLabelText('Mức độ'))
  await user.click(await screen.findByTitle('Khẩn'))
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  await screen.findByText('Đã đăng thông báo')
  expect(writes[0]?.body).toEqual({
    title: 'T',
    body: 'N',
    priority: 'URGENT',
    pinned: true,
    classId: null
  })
})

it('sửa và xóa', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: teacher() })
  await user.click(await screen.findByRole('button', { name: 'Sửa' }))
  const title = screen.getByLabelText('Tiêu đề')
  expect(title).toHaveValue('Mang sách cũ')
  await user.clear(title)
  await user.type(title, 'Mới tiêu đề')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await screen.findByText('Đã lưu thông báo')
  const patch = writes.find((w) => w.method === 'PATCH')
  expect(patch?.url).toMatch(/announcements\/a2$/)
  expect(patch?.body).toMatchObject({ title: 'Mới tiêu đề' })
  await user.click(await screen.findByRole('button', { name: 'Xóa' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  expect(await screen.findByText('Đã xóa thông báo')).toBeInTheDocument()
  expect(writes.some((w) => w.method === 'DELETE' && w.url.endsWith('/a2'))).toBe(true)
})

it('lỗi 403 hiện thông điệp', async () => {
  createFail = true
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  await user.type(screen.getByLabelText('Tiêu đề'), 'T')
  await user.type(screen.getByLabelText('Nội dung'), 'N')
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  expect(await screen.findByText('Chỉ Quản lý được đăng thông báo cả trường')).toBeInTheDocument()
})

it('màn hẹp: form là Drawer 100%', async () => {
  setViewport(390)
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  await screen.findByLabelText('Tiêu đề')
  expect(document.querySelector('.ant-drawer')).not.toBeNull()
  expect(document.querySelector('.ant-modal')).toBeNull()
})
