import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MyLeavesPanel } from '../../src/pages/academics/leave/MyLeavesPanel'
import { leave } from '../fixtures/leave'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

let listUrls: URL[] = []
let posts: { url: string; body: unknown }[] = []
let createResult: { status: number; json: Record<string, unknown> }
beforeEach(() => {
  listUrls = []
  posts = []
  setViewport(1440)
  createResult = { status: 201, json: { ...leave() } }
  server.use(
    http.get('*/api/v1/leave-requests/students', () =>
      HttpResponse.json([{ id: 's2', fullName: 'Nguyễn Thị Bình', className: '10A1' }])
    ),
    http.get('*/api/v1/leave-requests', ({ request }) => {
      listUrls.push(new URL(request.url))
      return HttpResponse.json({
        items: [
          leave({ id: 'l1', state: 'OVERDUE', status: 'APPROVED', lateMinutes: 35 }),
          leave({
            id: 'l2',
            state: 'REJECTED',
            status: 'REJECTED',
            decisionNote: 'Không có phụ huynh đón',
            decidedByName: 'Cô Hoa'
          }),
          leave({ id: 'l3', canCancel: true })
        ],
        total: 3
      })
    }),
    http.post('*/api/v1/leave-requests', async ({ request }) => {
      posts.push({ url: request.url, body: await request.json() })
      return HttpResponse.json(createResult.json, { status: createResult.status })
    }),
    http.post('*/api/v1/leave-requests/:id/cancel', ({ request }) => {
      posts.push({ url: request.url, body: null })
      return HttpResponse.json(leave({ status: 'CANCELLED', state: 'CANCELLED' }))
    })
  )
})
afterEach(() => vi.useRealTimers())

it('danh sách đơn của tôi, hủy đơn', async () => {
  const { user } = renderWithProviders(<MyLeavesPanel />, { me: makeMe() })
  expect(await screen.findByText('Quá giờ chưa về · 35 phút')).toBeInTheDocument()
  expect(listUrls[0]?.search).toBe('?view=mine&state=ALL&page=1&pageSize=15')
  expect(screen.getByText('Lý do từ chối: Không có phụ huynh đón')).toBeInTheDocument()
  expect(screen.queryByText('Đơn tôi tạo')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hủy đơn' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  expect(await screen.findByText('Đã hủy đơn')).toBeInTheDocument()
  expect(posts.filter((p) => p.url.endsWith('/l3/cancel'))).toHaveLength(1)
})

it('gửi đơn: kiểm tra lý do, giờ, thành công và lỗi', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 9, 9, 0))
  const { user } = renderWithProviders(<MyLeavesPanel />, { me: makeMe() })
  await user.click(await screen.findByRole('button', { name: /Xin ra ngoài/ }))
  await user.click(await screen.findByRole('button', { name: 'Gửi đơn' }))
  expect(await screen.findByText('Vui lòng nhập lý do')).toBeInTheDocument()
  expect(posts).toHaveLength(0)
  await user.type(screen.getByLabelText('Lý do'), 'Về nhà')
  for (const [label, v] of [
    ['Giờ đi dự kiến', '15:00 09/12/2026'],
    ['Giờ về dự kiến', '14:00 09/12/2026']
  ] as const) {
    const input = screen.getByLabelText(label)
    await user.clear(input)
    await user.type(input, `${v}{Enter}`)
  }
  await user.click(screen.getByRole('button', { name: 'Gửi đơn' }))
  expect(await screen.findByText('Giờ về phải sau giờ đi')).toBeInTheDocument()
  expect(posts).toHaveLength(0)
  createResult = {
    status: 409,
    json: { error: { code: 'too_many_open_leaves', message: 'Mỗi học sinh tối đa 5 đơn đang mở' } }
  }
  const ret = screen.getByLabelText('Giờ về dự kiến')
  await user.clear(ret)
  await user.type(ret, '18:00 09/12/2026{Enter}')
  expect(await screen.findByText('Mỗi học sinh tối đa 5 đơn đang mở')).toBeInTheDocument()
  expect(posts[0]?.body).toEqual({
    reason: 'Về nhà',
    plannedOutAt: new Date(2026, 11, 9, 15, 0).toISOString(),
    plannedReturnAt: new Date(2026, 11, 9, 18, 0).toISOString()
  })
  createResult = { status: 201, json: { ...leave() } }
  await user.click(screen.getByRole('button', { name: 'Gửi đơn' }))
  expect(await screen.findByText('Đã gửi đơn xin ra ngoài')).toBeInTheDocument()
  expect(posts).toHaveLength(2)
}, 60_000)

it('lớp trưởng: đơn tôi tạo và tạo hộ bạn', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 9, 9, 0))
  const { user } = renderWithProviders(<MyLeavesPanel />, {
    me: makeMe({ capabilities: { requestLeaveForClassmates: true } })
  })
  await user.click(await screen.findByText('Đơn tôi tạo'))
  await waitFor(() =>
    expect(listUrls.some((u) => u.searchParams.get('view') === 'created')).toBe(true)
  )
  await user.click(screen.getByRole('button', { name: /Xin ra ngoài/ }))
  expect((await screen.findAllByText('Bản thân')).length).toBeGreaterThan(0)
  await user.click(screen.getByLabelText('Cho'))
  await user.click(await screen.findByText('Nguyễn Thị Bình · 10A1'))
  await user.type(screen.getByLabelText('Lý do'), 'Khám bệnh')
  await user.click(screen.getByRole('button', { name: 'Gửi đơn' }))
  await waitFor(() => expect(posts).toHaveLength(1))
  expect((posts[0]?.body as { studentId: string }).studentId).toBe('s2')
}, 60_000)

it('bộ lọc trạng thái chỉ gửi khi bấm Tìm kiếm; không có Xuất Excel', async () => {
  const { user } = renderWithProviders(<MyLeavesPanel />, { me: makeMe() })
  await screen.findByText('Quá giờ chưa về · 35 phút')
  expect(screen.queryByRole('link', { name: /Xuất Excel/ })).toBeNull()
  await user.click(screen.getByLabelText('Trạng thái'))
  await user.click(await screen.findByText('Đã duyệt'))
  expect(listUrls.some((u) => u.searchParams.get('state') === 'APPROVED')).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() =>
    expect(listUrls.some((u) => u.searchParams.get('state') === 'APPROVED')).toBe(true)
  )
})

it('mobile: Drawer rộng 100%', async () => {
  setViewport(390)
  const { user } = renderWithProviders(<MyLeavesPanel />, { me: makeMe() })
  await user.click(await screen.findByRole('button', { name: /Xin ra ngoài/ }))
  await screen.findByLabelText('Lý do')
  const wrapper = document.querySelector<HTMLElement>('.ant-drawer-content-wrapper')
  expect(wrapper?.style.width).toBe('100%')
})
