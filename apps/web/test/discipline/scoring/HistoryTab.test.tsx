import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { EvaluationDetailDto, EvaluationRowDto } from '@sotd/shared'
import { vnDayKey, weekStartOf } from '@sotd/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { HistoryTab } from '../../../src/pages/discipline/scoring/history/HistoryTab'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 90000 })
vi.mock('../../../src/lib/image', () => ({ compressImage: vi.fn(async () => '/9j/') }))

const w = weekStartOf(vnDayKey(new Date()))
const teacher = makeMe({ user: { role: 'TEACHER' } })
const admin = makeMe({ user: { role: 'ADMIN' } })

const row: EvaluationRowDto = {
  id: 'e1',
  batchId: 'b1',
  categoryId: 'cat1',
  categoryName: 'Nội vụ',
  deduction: 1.5,
  details: {
    levels: [
      {
        levelId: 'l1',
        code: 'V1',
        description: 'Rác chưa đổ',
        points: 0.5,
        unit: 'lỗi',
        quantity: 3
      }
    ],
    extras: []
  },
  source: 'MANUAL',
  criterionId: 'c1',
  criterionName: 'Vệ sinh',
  maxScore: 5,
  score: 3.5,
  note: 'Hơi bẩn',
  targetId: 'r1',
  targetName: 'P101',
  className: '10A1',
  scorerName: 'Cô Hoa',
  mine: true,
  canEdit: true,
  canDelete: false,
  adjustedByAppeal: false,
  photoCount: 1,
  createdAt: '2026-12-08T13:15:00Z',
  updatedAt: '2026-12-08T13:15:00Z'
} as EvaluationRowDto
const reminder: EvaluationRowDto = {
  ...row,
  id: 'e2',
  createdAt: '2026-12-08T14:00:00Z',
  source: 'REMINDER',
  criterionId: null,
  criterionName: 'Nhắc nhở',
  score: 0,
  deduction: 0,
  details: { levels: [], extras: [] },
  mine: false,
  note: 'Chưa đổ rác'
} as EvaluationRowDto

function mockHistory(calls: URLSearchParams[] = [], total = 2, items = [row, reminder]) {
  server.use(
    http.get('*/api/v1/scoring/history', ({ request }) => {
      calls.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items, total, page: 1, pageSize: 50 })
    })
  )
}

function mockDetail(over: Partial<EvaluationDetailDto> = {}) {
  server.use(
    http.get('*/api/v1/evaluations/e1', () =>
      HttpResponse.json({
        ...row,
        photoUrls: ['/api/v1/files/evaluations/2026/12/a.jpg?exp=1&sig=ab'],
        ...over
      })
    )
  )
}

beforeEach(() => {
  setViewport(1440)
  server.use(
    http.get('*/api/v1/classes', () => HttpResponse.json([])),
    http.get('*/api/v1/scoring/categories', () => HttpResponse.json([]))
  )
})

const calls: URLSearchParams[] = []

it('gọi API lần đầu với khoảng tuần này và hiện dòng, trạng thái đề nghị', async () => {
  calls.length = 0
  mockHistory(calls, 3, [
    row,
    reminder,
    { ...row, id: 'e3', openAppeal: true } as EvaluationRowDto,
    { ...row, id: 'e4', adjustedByAppeal: true } as EvaluationRowDto
  ])
  renderWithProviders(<HistoryTab />, { me: teacher })
  expect((await screen.findAllByText('20:15 08/12/2026')).length).toBeGreaterThan(0)
  expect(calls[0]?.get('from')).toBe(w)
  expect(calls[0]?.get('to')).toBe(vnDayKey(new Date()))
  expect(calls[0]?.get('page')).toBe('1')
  expect(calls[0]?.get('pageSize')).toBe('15')
  expect(screen.getAllByText('P101').length).toBe(4)
  expect(screen.getAllByText('3,5/5').length).toBeGreaterThan(0)
  expect(screen.getByText('Đang đề nghị')).toBeInTheDocument()
  expect(screen.getByText('Đã chỉnh theo đề nghị')).toBeInTheDocument()
  expect(screen.getAllByText('Nhắc nhở').length).toBeGreaterThan(0)
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; link Xuất Excel dùng bộ lọc đã áp dụng', async () => {
  calls.length = 0
  mockHistory(calls)
  const { user } = renderWithProviders(<HistoryTab />, {
    me: teacher,
    route: '/ne-nep/cham-diem/lich-su'
  })
  await screen.findAllByText('20:15 08/12/2026')
  const before = calls.length
  await user.type(screen.getByRole('textbox', { name: 'Đối tượng' }), 'P1')
  expect(calls.length).toBe(before)
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).not.toHaveAttribute(
    'href',
    expect.stringContaining('q=P1')
  )
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(calls.at(-1)?.get('q')).toBe('P1'))
  expect(calls.at(-1)?.get('page')).toBe('1')
  const link = screen.getByRole('link', { name: /Xuất Excel/ })
  expect(link).toHaveAttribute('href', expect.stringContaining('/api/v1/scoring/history/export?'))
  expect(link).toHaveAttribute('href', expect.stringContaining('q=P1'))
})

it('đổi trang gửi page=2', async () => {
  calls.length = 0
  mockHistory(calls, 40)
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await screen.findAllByText('20:15 08/12/2026')
  await user.click(within(await screen.findByTitle('2')).getByText('2'))
  await waitFor(() => expect(calls.at(-1)?.get('page')).toBe('2'))
})

it('nút Sửa chỉ hiện ở dòng canEdit', async () => {
  mockHistory([], 2, [row, { ...reminder, canEdit: false } as EvaluationRowDto])
  renderWithProviders(<HistoryTab />, { me: teacher })
  await screen.findAllByText('20:15 08/12/2026')
  expect(screen.getAllByRole('button', { name: 'Sửa' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Xem' })).toHaveLength(2)
})

it('màn hẹp hiện dạng thẻ', async () => {
  setViewport(390)
  mockHistory()
  renderWithProviders(<HistoryTab />, { me: teacher })
  expect((await screen.findAllByText('P101')).length).toBeGreaterThan(0)
  expect(document.querySelector('table')).toBeNull()
})
it('mở chi tiết, sửa số lượng mức chỉ gửi levels + extras', async () => {
  mockHistory()
  mockDetail()
  const bodies: unknown[] = []
  server.use(
    http.patch('*/api/v1/evaluations/e1', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json({ ...row, photoUrls: [] })
    })
  )
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  const img = await screen.findByRole('img', { name: /Ảnh 1/ })
  expect(img.getAttribute('src')).toContain('/api/v1/files/evaluations/')
  await user.click(await screen.findByRole('checkbox', { name: /\(V1\)/ }))
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
  await waitFor(() =>
    expect(bodies).toEqual([{ levels: [{ levelId: 'l1', quantity: 0 }], extras: [] }])
  )
})

it('phát sinh thiếu lý do bị chặn, không PATCH', async () => {
  mockHistory()
  mockDetail()
  let patched = 0
  server.use(http.patch('*/api/v1/evaluations/e1', () => (patched++, HttpResponse.json(row))))
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  await user.click(await screen.findByRole('button', { name: /Thêm lỗi phát sinh/ }))
  await user.type(await screen.findByLabelText('Điểm phát sinh Vệ sinh 1'), '1')
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
  expect(await screen.findByText('Vui lòng nhập lý do phát sinh')).toBeInTheDocument()
  expect(patched).toBe(0)
})

it('lỗi máy chủ hiện thông điệp', async () => {
  mockHistory()
  mockDetail()
  server.use(
    http.patch('*/api/v1/evaluations/e1', () =>
      HttpResponse.json(
        { error: { code: 'invalid_score', message: 'Điểm không hợp lệ (máy chủ)' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  await user.click(await screen.findByRole('checkbox', { name: /\(V1\)/ }))
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
  expect(await screen.findByText('Điểm không hợp lệ (máy chủ)')).toBeInTheDocument()
})

it('thay ảnh gửi image', async () => {
  mockHistory()
  mockDetail()
  const bodies: Array<Record<string, unknown>> = []
  server.use(
    http.patch('*/api/v1/evaluations/e1', async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ ...row, photoUrls: [] })
    })
  )
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  await screen.findByText('Thay ảnh')
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })
  await user.upload(screen.getByLabelText('Chọn ảnh'), file)
  await user.click(await screen.findByRole('button', { name: 'Lưu thay đổi' }))
  await waitFor(() => expect(bodies[0]?.image).toBe('/9j/'))
})

it('canEdit false: không có nút lưu; mine thì báo quá 24 giờ', async () => {
  mockHistory()
  mockDetail({ canEdit: false, mine: true })
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  expect(
    await screen.findByText('Đã quá 24 giờ — chỉ Quản lý sửa được dòng này')
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
})

it('chi tiết đã sửa qua xem lại: báo khóa, không báo quá 24 giờ', async () => {
  mockHistory()
  mockDetail({ canEdit: false, mine: true, adjustedByAppeal: true })
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  expect(
    await screen.findByText('Dòng đã được sửa qua đề nghị xem lại — chỉ Quản lý sửa được')
  ).toBeInTheDocument()
  expect(screen.queryByText(/Đã quá 24 giờ/)).not.toBeInTheDocument()
})

it('canEdit false của người khác: không báo quá 24 giờ', async () => {
  mockHistory()
  mockDetail({ canEdit: false, mine: false })
  const { user } = renderWithProviders(<HistoryTab />, { me: teacher })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  expect(await screen.findByText('Cô Hoa')).toBeInTheDocument()
  expect(screen.queryByText(/Đã quá 24 giờ/)).not.toBeInTheDocument()
})

it('Quản lý xóa dòng; GV không thấy nút Xóa', async () => {
  mockHistory()
  mockDetail()
  let deleted = 0
  server.use(
    http.delete(
      '*/api/v1/evaluations/e1',
      () => (deleted++, new HttpResponse(null, { status: 204 }))
    )
  )
  const { user, unmount } = renderWithProviders(<HistoryTab />, { me: admin })
  await user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  await user.click(await screen.findByRole('button', { name: 'Xóa dòng' }))
  expect(await screen.findByText('Xóa dòng điểm này? Không thể hoàn tác.')).toBeInTheDocument()
  const pop = document.querySelector('.ant-popover') as HTMLElement
  await user.click(within(pop).getByRole('button', { name: 'Xóa' }))
  await waitFor(() => expect(deleted).toBe(1))
  unmount()

  mockHistory()
  mockDetail()
  const second = renderWithProviders(<HistoryTab />, { me: teacher })
  await second.user.click((await screen.findAllByRole('button', { name: 'Xem' }))[0]!)
  await screen.findByRole('button', { name: 'Lưu thay đổi' })
  expect(screen.queryByRole('button', { name: 'Xóa dòng' })).not.toBeInTheDocument()
}, 60_000)
