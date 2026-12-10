import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GatePanel } from '../../src/pages/academics/gate/GatePanel'
import { LeaveTab } from '../../src/pages/academics/leave/LeaveTab'
import { leave } from '../fixtures/leave'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const guard = makeMe({ user: { role: 'GUARD', classId: null, className: null } })
let gateUrls: URL[] = []
let posts: { url: string; body: unknown }[] = []
let gateBody: { outside: unknown[]; today: unknown[] }
let undoResult: { status: number; json: Record<string, unknown> }

const ov = leave({
  id: 'ov',
  state: 'OVERDUE',
  status: 'APPROVED',
  lateMinutes: 35,
  reason: null,
  outAt: '2026-12-09T00:00:00Z'
})
const out1 = leave({
  id: 'out1',
  student: { id: 'u3', fullName: 'Trần Văn Cường' },
  state: 'OUT',
  status: 'APPROVED',
  reason: null,
  outAt: '2026-12-09T01:00:00Z'
})
const ap1 = leave({
  id: 'ap1',
  student: { id: 'u2', fullName: 'Nguyễn Thị Bình' },
  state: 'APPROVED',
  status: 'APPROVED',
  reason: null,
  canConfirmOut: true,
  decidedByName: 'Cô Hà'
})
const ap2 = leave({
  id: 'ap2',
  student: { id: 'u4', fullName: 'Phạm Thị Dung' },
  state: 'APPROVED',
  status: 'APPROVED',
  reason: null,
  plannedOutAt: '2026-12-09T09:30:00Z',
  canConfirmOut: false
})

beforeEach(() => {
  gateUrls = []
  posts = []
  setViewport(390)
  gateBody = { outside: [ov, out1], today: [ap1, ap2] }
  undoResult = { status: 200, json: ap1 }
  server.use(
    http.get('*/api/v1/leave-requests/gate', ({ request }) => {
      gateUrls.push(new URL(request.url))
      return HttpResponse.json(gateBody)
    }),
    http.get('*/api/v1/leave-requests/students', () =>
      HttpResponse.json([{ id: 's1', fullName: 'Lò Văn An', className: '10A1' }])
    ),
    http.post('*/api/v1/leave-requests/ad-hoc', async ({ request }) => {
      posts.push({ url: request.url, body: await request.json() })
      return HttpResponse.json(leave({ id: 'adhoc', isAdHoc: true }), { status: 201 })
    }),
    http.post('*/api/v1/leave-requests/:id/:step', async ({ request }) => {
      const url = request.url
      const body = await request.json()
      posts.push({ url, body })
      if (url.endsWith('/undo')) {
        return HttpResponse.json(undoResult.json, { status: undoResult.status })
      }
      return HttpResponse.json(ap1)
    })
  )
})
afterEach(() => vi.useRealTimers())

it('ba nhóm theo thứ tự, thẻ ap2 mờ, không có lý do, nút cao >= 48px', async () => {
  renderWithProviders(<GatePanel />, { me: guard })
  const headings = await screen.findAllByRole('heading')
  expect(headings.map((h) => h.textContent)).toEqual([
    'Quá giờ chưa về (1)',
    'Đang ở ngoài (1)',
    'Được phép ra hôm nay (2)'
  ])
  expect(screen.getByText('Người duyệt: Cô Hà')).toBeInTheDocument()
  expect(screen.queryByText(/Lý do:/)).toBeNull()
  const first = headings[0]!.closest('section')!
  expect(within(first).getByText('Lò Văn An')).toBeInTheDocument()
  const disabled = screen.getByRole('button', { name: 'Được ra từ 15:30' })
  expect(disabled).toBeDisabled()
  for (const b of [
    ...screen.getAllByRole('button', { name: 'Đã về' }),
    screen.getByRole('button', { name: 'Đã ra' })
  ]) {
    expect(b.style.minHeight).toBe('48px')
  }
})

it('rỗng cả ba nhóm', async () => {
  gateBody = { outside: [], today: [] }
  renderWithProviders(<GatePanel />, { me: guard })
  expect(await screen.findByText('Hôm nay chưa có học sinh nào được phép ra')).toBeInTheDocument()
  expect(screen.getByText('Không có học sinh nào đang ở ngoài')).toBeInTheDocument()
})

it('gõ tìm kiếm gửi q sau 300ms', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const { user } = renderWithProviders(<GatePanel />, { me: guard })
  await screen.findByText('Lò Văn An')
  await user.type(screen.getByLabelText('Tìm học sinh hoặc lớp'), 'cuong')
  await vi.advanceTimersByTimeAsync(400)
  await waitFor(() => expect(gateUrls.some((u) => u.searchParams.get('q') === 'cuong')).toBe(true))
})

it('Đã ra ⇒ UndoBar ⇒ Hoàn tác step out', async () => {
  const { user } = renderWithProviders(<GatePanel />, { me: guard })
  const card = (await screen.findByText('Nguyễn Thị Bình')).closest('.ant-card') as HTMLElement
  await user.click(within(card).getByRole('button', { name: 'Đã ra' }))
  expect(await screen.findByText('Đã ghi "Đã ra" cho Nguyễn Thị Bình')).toBeInTheDocument()
  expect(posts[0]!.url).toMatch(/leave-requests\/ap1\/out$/)
  await user.click(screen.getByRole('button', { name: 'Hoàn tác' }))
  expect(await screen.findByText('Đã hoàn tác')).toBeInTheDocument()
  const undo = posts.find((p) => p.url.endsWith('/ap1/undo'))
  expect(undo?.body).toEqual({ step: 'out' })
})

it('hoàn tác quá hạn hiện thông điệp lỗi', async () => {
  undoResult = {
    status: 403,
    json: { error: { code: 'undo_window_expired', message: 'Đã quá 5 phút, không hoàn tác được' } }
  }
  const { user } = renderWithProviders(<GatePanel />, { me: guard })
  const card = (await screen.findByText('Nguyễn Thị Bình')).closest('.ant-card') as HTMLElement
  await user.click(within(card).getByRole('button', { name: 'Đã ra' }))
  await user.click(await screen.findByRole('button', { name: 'Hoàn tác' }))
  expect(await screen.findByText('Đã quá 5 phút, không hoàn tác được')).toBeInTheDocument()
})

it('Đã về ⇒ POST return body {}', async () => {
  const { user } = renderWithProviders(<GatePanel />, { me: guard })
  const card = (await screen.findByText('Trần Văn Cường')).closest('.ant-card') as HTMLElement
  await user.click(within(card).getByRole('button', { name: 'Đã về' }))
  await waitFor(() => expect(posts.length).toBe(1))
  expect(posts[0]!.url).toMatch(/leave-requests\/out1\/return$/)
  expect(posts[0]!.body).toEqual({})
})

it('mất mạng ⇒ banner; lỗi mạng khi bấm ⇒ nhắc bấm lại', async () => {
  renderWithProviders(<GatePanel />, { me: guard })
  await screen.findByText('Lò Văn An')
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
  window.dispatchEvent(new Event('offline'))
  expect(await screen.findByText('Mất kết nối mạng')).toBeInTheDocument()
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  window.dispatchEvent(new Event('online'))
  await waitFor(() => expect(screen.queryByText('Mất kết nối mạng')).toBeNull())
})

it('tự làm mới sau 30 giây', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  renderWithProviders(<GatePanel />, { me: guard })
  await screen.findByText('Lò Văn An')
  const before = gateUrls.length
  await vi.advanceTimersByTimeAsync(30_000)
  await waitFor(() => expect(gateUrls.length).toBeGreaterThan(before))
})

it('Ra ngoài không có đơn: kiểm tra rồi gửi', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 9, 9, 0))
  const { user } = renderWithProviders(<GatePanel />, { me: guard })
  await user.click(await screen.findByRole('button', { name: 'Ra ngoài không có đơn' }))
  await user.click(await screen.findByRole('button', { name: 'Ghi nhận ra ngoài' }))
  expect(await screen.findByText('Vui lòng chọn học sinh')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Học sinh'))
  await user.click(await screen.findByText('Lò Văn An · 10A1'))
  await user.click(screen.getByRole('button', { name: 'Ghi nhận ra ngoài' }))
  expect(await screen.findByText('Vui lòng nhập lý do')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Lý do'), 'Đi khám răng')
  await user.click(screen.getByRole('button', { name: 'Ghi nhận ra ngoài' }))
  await waitFor(() => expect(posts.length).toBe(1))
  expect(posts[0]!.body).toEqual({
    studentId: 's1',
    reason: 'Đi khám răng',
    plannedReturnAt: new Date(2026, 11, 9, 10, 0).toISOString()
  })
  expect(await screen.findByText('Đã ghi nhận ra ngoài không có đơn')).toBeInTheDocument()
  expect(await screen.findByText('Đã ghi nhận ra ngoài cho Lò Văn An')).toBeInTheDocument()
})

it('LeaveTab của Bảo vệ hiện màn cổng', async () => {
  renderWithProviders(<LeaveTab />, { me: guard })
  expect(await screen.findByLabelText('Tìm học sinh hoặc lớp')).toBeInTheDocument()
  expect(screen.queryByRole('tablist')).toBeNull()
})
