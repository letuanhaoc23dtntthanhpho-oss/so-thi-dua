import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { AppealDetailDto, AppealDto } from '@sotd/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { AppealsPage } from '../../../src/pages/discipline/appeals/AppealsPage'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 90000 })

const nn = makeMe({
  user: { role: 'TEACHER', isDisciplineTeacher: true, classId: null, className: null }
})
const principal = makeMe({ user: { role: 'PRINCIPAL', classId: null, className: null } })
const admin = makeMe({ user: { role: 'ADMIN', classId: null, className: null } })
const redFlag = makeMe({ user: { isRedFlag: true } })

const base: AppealDto = {
  id: 'a1',
  status: 'OPEN',
  overdue: false,
  reason: 'Phòng đã dọn',
  hasEvidence: true,
  originalScore: 3,
  newScore: null,
  resolutionNote: null,
  resolvedByName: null,
  resolvedAt: null,
  createdAt: '2026-12-08T04:00:00Z',
  className: '10A1',
  submitter: { id: 'u9', fullName: 'Lò Văn An', kind: 'MONITOR' },
  evaluation: {
    id: 'e1',
    categoryId: 'cat1',
    categoryName: 'Nội vụ',
    source: 'MANUAL',
    criterionName: 'Vệ sinh',
    maxScore: 5,
    score: 3,
    note: null,
    targetName: 'P101',
    scorerName: 'Cờ Đỏ Một',
    createdAt: '2026-12-08T03:00:00Z'
  },
  canResolve: true
}
const detail = (over: Partial<AppealDetailDto> = {}): AppealDetailDto => ({
  ...base,
  photoUrls: ['/api/v1/files/evaluations/x.jpg'],
  evidenceUrl: '/api/v1/files/appeals/y.jpg',
  ...over
})

function mockList(
  calls: URLSearchParams[] = [],
  items: AppealDto[] = [{ ...base, canResolve: false }]
) {
  server.use(
    http.get('*/api/v1/appeals', ({ request }) => {
      calls.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 20 })
    })
  )
}
function mockDetail(d: AppealDetailDto, hits: string[] = []) {
  server.use(
    http.get('*/api/v1/appeals/a1', () => {
      hits.push('get')
      return HttpResponse.json(d)
    })
  )
}

beforeEach(() => {
  server.use(http.get('*/api/v1/classes', () => HttpResponse.json([])))
})

it('hiện hàng đợi, nhãn Quá hạn, điểm lúc gửi; mặc định status=OPEN, 15 dòng/trang', async () => {
  setViewport(1440)
  const calls: URLSearchParams[] = []
  mockList(calls, [
    { ...base, id: 'a0', overdue: true },
    {
      ...base,
      id: 'a2',
      evaluation: { ...base.evaluation, id: 'e2', score: 4 },
      originalScore: 3
    }
  ])
  renderWithProviders(<AppealsPage />, { me: nn, route: '/ne-nep/xem-lai' })
  expect(await screen.findByText('Quá hạn')).toBeInTheDocument()
  expect(screen.getAllByText('Lò Văn An (Lớp trưởng)').length).toBeGreaterThan(0)
  expect(screen.getAllByText('10A1').length).toBeGreaterThan(0)
  expect(screen.getByText('4/5 (lúc gửi 3)')).toBeInTheDocument()
  expect(calls[0]!.get('status')).toBe('OPEN')
  expect(calls[0]!.get('page')).toBe('1')
  expect(calls[0]!.get('pageSize')).toBe('15')
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; link Xuất Excel dùng bộ lọc đã áp dụng', async () => {
  setViewport(1440)
  const calls: URLSearchParams[] = []
  mockList(calls)
  const { user } = renderWithProviders(<AppealsPage />, { me: nn, route: '/ne-nep/xem-lai' })
  await screen.findByText('Lò Văn An (Lớp trưởng)')
  const before = calls.length
  await user.type(screen.getByRole('textbox', { name: 'Người gửi / đối tượng' }), 'An')
  await user.click(screen.getByRole('checkbox', { name: 'Chỉ quá hạn' }))
  expect(calls.length).toBe(before)
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).not.toHaveAttribute(
    'href',
    expect.stringContaining('q=An')
  )
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(calls.at(-1)?.get('q')).toBe('An'))
  expect(calls.at(-1)?.get('overdue')).toBe('true')
  expect(calls.at(-1)?.get('page')).toBe('1')
  const link = screen.getByRole('link', { name: /Xuất Excel/ })
  expect(link).toHaveAttribute('href', expect.stringContaining('/api/v1/appeals/export?'))
  expect(link).toHaveAttribute('href', expect.stringContaining('q=An'))
  expect(link).toHaveAttribute('href', expect.stringContaining('overdue=true'))
})

it('đổi trang gửi page=2', async () => {
  setViewport(1440)
  const calls: URLSearchParams[] = []
  server.use(
    http.get('*/api/v1/appeals', ({ request }) => {
      calls.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items: [base], total: 40 })
    })
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: nn, route: '/ne-nep/xem-lai' })
  await screen.findByText('Lò Văn An (Lớp trưởng)')
  await user.click(within(await screen.findByTitle('2')).getByText('2'))
  await waitFor(() => expect(calls.at(-1)?.get('page')).toBe('2'))
})

it('Duyệt/Từ chối chỉ khi canResolve và mở drawer; Cờ đỏ không có nút', async () => {
  setViewport(1440)
  mockList(undefined, [base])
  mockDetail(detail())
  const first = renderWithProviders(<AppealsPage />, { me: nn, route: '/ne-nep/xem-lai' })
  await screen.findByText('Lò Văn An (Lớp trưởng)')
  expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument()
  await first.user.click(screen.getByRole('button', { name: 'Duyệt' }))
  expect(await screen.findByLabelText('Điểm mới')).toBeInTheDocument()
  first.unmount()

  mockList(undefined, [{ ...base, canResolve: false }])
  renderWithProviders(<AppealsPage />, { me: redFlag, route: '/ne-nep/xem-lai' })
  await screen.findByText('Lò Văn An (Lớp trưởng)')
  expect(screen.queryByRole('button', { name: 'Duyệt' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Xem' })).toBeInTheDocument()
})
it('?id=a1 mở drawer với ảnh dòng và ảnh bằng chứng', async () => {
  setViewport(1440)
  mockList()
  const hits: string[] = []
  mockDetail(detail(), hits)
  renderWithProviders(<AppealsPage />, { me: nn, route: '/xem-lai?id=a1' })
  expect(await screen.findByText('Ảnh bằng chứng')).toBeInTheDocument()
  expect(hits).toHaveLength(1)
  await waitFor(() => expect(document.querySelectorAll('.ant-drawer img')).toHaveLength(2))
})

it('chấp nhận: điểm sai bị chặn, điểm đúng gửi newScore và note', async () => {
  setViewport(1440)
  mockList()
  mockDetail(detail())
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/appeals/a1/accept', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(detail({ status: 'ACCEPTED', canResolve: false }))
    })
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: nn, route: '/xem-lai?id=a1' })
  const score = await screen.findByLabelText('Điểm mới')
  expect(Number((score as HTMLInputElement).value)).toBe(3)
  await user.clear(score)
  await user.type(score, '4.1')
  await user.click(screen.getByRole('button', { name: 'Chấp nhận' }))
  expect(await screen.findByText('Điểm phải là bội số của 0,25, từ 0 đến 5')).toBeInTheDocument()
  expect(bodies).toHaveLength(0)
  await user.clear(score)
  await user.type(score, '4.25')
  await user.type(screen.getByLabelText('Ghi chú'), 'Đã kiểm tra lại')
  await user.click(screen.getByRole('button', { name: 'Chấp nhận' }))
  expect(await screen.findByText('Đã chấp nhận đề nghị')).toBeInTheDocument()
  expect(bodies).toEqual([{ newScore: 4.25, note: 'Đã kiểm tra lại' }])
})

it('từ chối: ghi chú bắt buộc', async () => {
  setViewport(1440)
  mockList()
  mockDetail(detail())
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/appeals/a1/reject', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(detail({ status: 'REJECTED', canResolve: false }))
    })
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: nn, route: '/xem-lai?id=a1' })
  await screen.findByLabelText('Điểm mới')
  await user.click(screen.getByRole('button', { name: 'Từ chối' }))
  expect(await screen.findByText('Vui lòng nhập lý do từ chối')).toBeInTheDocument()
  expect(bodies).toHaveLength(0)
  await user.type(screen.getByLabelText('Ghi chú'), 'Ảnh cho thấy rác')
  await user.click(screen.getByRole('button', { name: 'Từ chối' }))
  expect(await screen.findByText('Đã từ chối đề nghị')).toBeInTheDocument()
  expect(bodies).toEqual([{ note: 'Ảnh cho thấy rác' }])
})

it('409 already_resolved hiện thông điệp', async () => {
  setViewport(1440)
  mockList()
  mockDetail(detail())
  server.use(
    http.post('*/api/v1/appeals/a1/accept', () =>
      HttpResponse.json(
        { error: { code: 'already_resolved', message: 'Đề nghị đã được xử lý' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: nn, route: '/xem-lai?id=a1' })
  await screen.findByLabelText('Điểm mới')
  await user.click(screen.getByRole('button', { name: 'Chấp nhận' }))
  expect(await screen.findByText('Đề nghị đã được xử lý')).toBeInTheDocument()
})

it('đề nghị của chính mình: Alert, không có nút', async () => {
  setViewport(1440)
  mockList()
  mockDetail(
    detail({ canResolve: false, submitter: { id: 'u1', fullName: 'Lò Văn An', kind: 'HOMEROOM' } })
  )
  renderWithProviders(<AppealsPage />, { me: nn, route: '/xem-lai?id=a1' })
  expect(
    await screen.findByText('Đây là đề nghị bạn gửi — người khác sẽ xử lý')
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Chấp nhận' })).not.toBeInTheDocument()
})

it('Cờ đỏ chỉ xem: Alert chỉ xem, không nút xử lý', async () => {
  setViewport(1440)
  mockList()
  mockDetail(detail({ canResolve: false }))
  renderWithProviders(<AppealsPage />, { me: redFlag, route: '/xem-lai?id=a1' })
  expect(
    await screen.findByText('Bạn chỉ xem được hàng đợi — Giáo viên phụ trách nề nếp xử lý đề nghị.')
  ).toBeInTheDocument()
  await screen.findByText('Ảnh bằng chứng')
  expect(screen.queryByRole('button', { name: 'Chấp nhận' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument()
  expect(screen.queryByText('Đây là đề nghị bạn gửi — người khác sẽ xử lý')).not.toBeInTheDocument()
})

it('màn hẹp dùng thẻ', async () => {
  setViewport(390)
  mockList()
  renderWithProviders(<AppealsPage />, { me: nn, route: '/xem-lai' })
  await screen.findByText('Lò Văn An (Lớp trưởng)')
  expect(document.querySelector('table')).toBeNull()
})

it.each([
  [
    'GVCN không nề nếp',
    makeMe({
      user: { role: 'TEACHER', classId: null, className: null },
      homeroomClasses: [{ id: 'c1', name: '10A1' }]
    })
  ],
  ['Hiệu trưởng', principal],
  ['ADMIN', admin],
  ['HS thường', makeMe()]
])('%s bị chuyển khỏi /xem-lai', async (_n, me) => {
  setViewport(1440)
  mockList()
  const { router } = renderWithProviders(<AppealsPage />, { me, route: '/xem-lai' })
  await waitFor(() => expect(router.state.location.pathname).not.toBe('/xem-lai'))
})
