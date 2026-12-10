import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ManageLeavesPanel } from '../../src/pages/academics/leave/ManageLeavesPanel'
import { leave } from '../fixtures/leave'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

let listUrls: URL[] = []
let posts: { url: string; body: unknown }[] = []
let items: ReturnType<typeof leave>[] = []
let total = 2
const gv = () =>
  makeMe({ user: { role: 'TEACHER' }, homeroomClasses: [{ id: 'c1', name: '10A1' }] })

beforeEach(() => {
  listUrls = []
  posts = []
  total = 2
  items = [
    leave({
      id: 'l1',
      student: { id: 's1', fullName: 'Lò Văn An' },
      canApprove: true,
      canReject: true
    }),
    leave({ id: 'l9', student: { id: 's9', fullName: 'Trần Văn Bảo' } })
  ]
  setViewport(1440)
  server.use(
    http.get('*/api/v1/leave-requests/gate', () => HttpResponse.json({ outside: [], today: [] })),
    http.get('*/api/v1/leave-requests/students', () =>
      HttpResponse.json([{ id: 's2', fullName: 'Nguyễn Thị Bình', className: '10A1' }])
    ),
    http.get('*/api/v1/leave-requests', ({ request }) => {
      const url = new URL(request.url)
      listUrls.push(url)
      return HttpResponse.json({ items, total })
    }),
    http.get('*/api/v1/classes', () =>
      HttpResponse.json([
        {
          id: 'c1',
          name: '10A1',
          deletedAt: null,
          homeroomTeacher: null,
          monitor: null,
          studentCount: 1
        },
        {
          id: 'c2',
          name: '10A2',
          deletedAt: null,
          homeroomTeacher: null,
          monitor: null,
          studentCount: 1
        }
      ])
    ),
    http.post('*/api/v1/leave-requests', async ({ request }) => {
      posts.push({ url: request.url, body: await request.json() })
      return HttpResponse.json(leave({ status: 'APPROVED' }), { status: 201 })
    }),
    http.post('*/api/v1/leave-requests/:id/:action', async ({ request }) => {
      posts.push({ url: request.url, body: await request.json().catch(() => null) })
      return HttpResponse.json(leave())
    })
  )
})
afterEach(() => vi.useRealTimers())

it('chờ duyệt: bảng, duyệt và từ chối (bắt buộc ghi chú)', async () => {
  const { user } = renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  expect(await screen.findByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'STT' })).toBeInTheDocument()
  expect(listUrls[0]?.searchParams.get('view')).toBe('class')
  expect(
    listUrls.some(
      (u) =>
        u.searchParams.get('state') === 'PENDING' &&
        u.searchParams.get('page') === '1' &&
        u.searchParams.get('pageSize') === '15'
    )
  ).toBe(true)
  const badge = await screen.findByText('2', { selector: '.ant-scroll-number-only-unit, sup *' })
  expect(badge).toBeInTheDocument()
  expect(screen.getAllByText('Về nhà').length).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Duyệt' }))
  expect(await screen.findByText('Đã duyệt đơn')).toBeInTheDocument()
  expect(posts[0]?.url).toContain('/l1/approve')
  expect(posts[0]?.body).toEqual({})
  await user.click(screen.getByRole('button', { name: 'Từ chối' }))
  await user.click(await screen.findByRole('button', { name: 'Xác nhận' }))
  expect(await screen.findByText('Vui lòng nhập lý do từ chối')).toBeInTheDocument()
  expect(posts).toHaveLength(1)
  await user.type(screen.getByLabelText('Lý do từ chối'), 'Không có phụ huynh đón')
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(posts).toHaveLength(2))
  expect(posts[1]?.body).toEqual({ note: 'Không có phụ huynh đón' })
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; đổi trang gửi page=2; xuất Excel dùng bộ lọc đã áp dụng', async () => {
  total = 31
  const { user } = renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  await screen.findByText('Lò Văn An')
  const exportLink = () => screen.getByRole('link', { name: /Xuất Excel/ })
  expect(exportLink()).toHaveAttribute(
    'href',
    '/api/v1/leave-requests/export?view=class&state=PENDING'
  )
  await user.type(screen.getByLabelText('Học sinh'), 'An')
  await new Promise((r) => setTimeout(r, 50))
  expect(listUrls.some((u) => u.searchParams.has('q'))).toBe(false)
  expect(exportLink()).toHaveAttribute(
    'href',
    '/api/v1/leave-requests/export?view=class&state=PENDING'
  )
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() =>
    expect(
      listUrls.some((u) => u.searchParams.get('q') === 'An' && u.searchParams.get('page') === '1')
    ).toBe(true)
  )
  expect(exportLink()).toHaveAttribute(
    'href',
    '/api/v1/leave-requests/export?view=class&state=PENDING&q=An'
  )
  expect(await screen.findByText('Tổng số dòng 31')).toBeInTheDocument()
  await user.click(document.querySelector('.ant-pagination-item-2 a')!)
  await waitFor(() => expect(listUrls.some((u) => u.searchParams.get('page') === '2')).toBe(true))
})

it('đang ở ngoài: quá giờ, đã về với modal giờ', async () => {
  items = [
    leave({
      id: 'l1',
      state: 'OVERDUE',
      status: 'APPROVED',
      lateMinutes: 35,
      outAt: '2026-12-09T08:00:00Z',
      canConfirmReturn: true
    })
  ]
  const { user } = renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  await user.click(await screen.findByText('Đang ở ngoài'))
  expect(await screen.findByText('Quá giờ chưa về · 35 phút')).toBeInTheDocument()
  expect(listUrls.some((u) => u.searchParams.get('state') === 'OUTSIDE')).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Đã về' }))
  await screen.findByLabelText('Giờ về thực tế')
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(posts).toHaveLength(1))
  expect(posts[0]?.url).toContain('/l1/return')
  expect(posts[0]?.body).toEqual({})
  await user.click(await screen.findByRole('button', { name: 'Đã về' }))
  const input = await screen.findByLabelText('Giờ về thực tế')
  await user.clear(input)
  await user.type(input, '13:40 09/12/2026{Enter}')
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(posts).toHaveLength(2))
  expect(posts[1]?.body).toEqual({ at: new Date(2026, 11, 9, 13, 40).toISOString() })
})

it('đã biết và thu hồi', async () => {
  items = [
    leave({ id: 'a1', isAdHoc: true, state: 'OUT', status: 'APPROVED', canAcknowledge: true }),
    leave({ id: 'a2', status: 'APPROVED', state: 'APPROVED', canCancel: true })
  ]
  const { user } = renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  await user.click(await screen.findByRole('button', { name: 'Đã biết' }))
  await waitFor(() => expect(posts[0]?.url).toContain('/a1/acknowledge'))
  await user.click(screen.getByRole('button', { name: 'Thu hồi' }))
  expect(await screen.findByText('Thu hồi đơn đã duyệt?')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(posts.some((p) => p.url.endsWith('/a2/cancel'))).toBe(true))
})

it('lịch sử: lọc trạng thái, không gửi khoảng ngày mặc định; cổng', async () => {
  const { user } = renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  await user.click(await screen.findByText('Lịch sử'))
  await waitFor(() =>
    expect(
      listUrls.some((u) => u.searchParams.get('state') === 'ALL' && !u.searchParams.has('from'))
    ).toBe(true)
  )
  expect(screen.getByLabelText('Từ ngày')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Trạng thái'))
  await user.click(await screen.findByText('Đã kết thúc'))
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() =>
    expect(listUrls.some((u) => u.searchParams.get('state') === 'FINISHED')).toBe(true)
  )
  await user.click(screen.getByText('Thực tế ra/vào cổng'))
  expect(await screen.findByPlaceholderText('Tìm học sinh hoặc lớp')).toBeInTheDocument()
})

it('tạo đơn cho HS', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 9, 9, 0))
  const { user } = renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  await user.click(await screen.findByRole('button', { name: /Tạo đơn cho HS/ }))
  const drawer = await screen.findByText('Tạo đơn cho học sinh')
  expect(drawer).toBeInTheDocument()
  await user.type(screen.getByLabelText('Lý do'), 'Khám bệnh')
  await user.click(screen.getByRole('button', { name: 'Gửi đơn' }))
  expect(await screen.findByText('Vui lòng chọn học sinh')).toBeInTheDocument()
  const drawerEl = document.querySelector<HTMLElement>('.ant-drawer')!
  await user.click(within(drawerEl).getByLabelText('Học sinh'))
  await user.click(await screen.findByText('Nguyễn Thị Bình · 10A1'))
  await user.click(screen.getByRole('button', { name: 'Gửi đơn' }))
  expect(await screen.findByText('Đã tạo đơn (đã duyệt)')).toBeInTheDocument()
  expect((posts[0]?.body as { studentId: string }).studentId).toBe('s2')
}, 60_000)

it('Quản lý: view=all và lọc lớp', async () => {
  const { user } = renderWithProviders(<ManageLeavesPanel />, {
    me: makeMe({ user: { role: 'PRINCIPAL' } })
  })
  await screen.findByText('Lò Văn An')
  expect(listUrls[0]?.searchParams.get('view')).toBe('all')
  await user.click(screen.getByLabelText('Lớp'))
  await user.click(await screen.findByText('10A2'))
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() =>
    expect(listUrls.some((u) => u.searchParams.get('classId') === 'c2')).toBe(true)
  )
})

it('mobile: dạng thẻ', async () => {
  setViewport(390)
  renderWithProviders(<ManageLeavesPanel />, { me: gv() })
  await screen.findByText('Lò Văn An · 10A1')
  expect(within(document.body).queryByRole('table')).toBeNull()
})
