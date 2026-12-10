import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { ResultAppealDto, ScoreRowDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ScoresTab } from '../../../src/pages/discipline/summary/ScoresTab'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
vi.mock('../../../src/lib/image', () => ({ compressImage: vi.fn(async () => '/9j/') }))

const row: ScoreRowDto = {
  id: 'e1',
  categoryId: 'cat1',
  categoryName: 'Nội vụ',
  deduction: 2,
  details: {
    levels: [
      { levelId: 'l1', code: 'V1', description: 'Rác', points: 1, unit: 'lỗi', quantity: 1 }
    ],
    extra: null
  },
  source: 'MANUAL',
  criterionId: 'k1',
  criterionName: 'Vệ sinh',
  maxScore: 5,
  score: 3,
  note: 'Hơi bẩn',
  targetName: 'P101',
  classId: 'c1',
  className: '10A1',
  scorerName: 'Cờ Đỏ',
  photoCount: 1,
  createdAt: '2026-12-08T13:15:00Z',
  adjustedByAppeal: false,
  appeal: null,
  appealBlock: null,
  canAppeal: false,
  canEdit: false,
  canDelete: false
}
const open: ResultAppealDto = {
  id: 'a1',
  status: 'OPEN',
  submitterKind: 'MONITOR',
  submitterName: 'Lớp Trưởng',
  reason: 'Đã dọn',
  hasEvidence: false,
  originalScore: 3,
  newScore: null,
  resolutionNote: null,
  resolvedByName: null,
  resolvedAt: null,
  createdAt: '2026-12-09T02:05:00Z',
  canWithdraw: true
}

const student = makeMe()
const staff = makeMe({
  user: { role: 'TEACHER', classId: null, className: null, isDisciplineTeacher: true }
})

/** Nút Xóa của dòng (bỏ nút xóa-giá-trị trong ô chọn ngày). */
const rowDeleteButtons = () =>
  screen.queryAllByRole('button', { name: 'Xóa' }).filter((b) => !b.closest('.ant-picker'))

const calls: URLSearchParams[] = []
function mockList(items: ScoreRowDto[] = [row], total = items.length) {
  calls.length = 0
  server.use(
    http.get('*/api/v1/discipline/scores', ({ request }) => {
      calls.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items, total, keptFrom: '2026-06-01' })
    }),
    http.get('*/api/v1/classes', () =>
      HttpResponse.json([{ id: 'c1', name: '10A1', deletedAt: null }])
    ),
    http.get('*/api/v1/scoring/categories', () => HttpResponse.json([]))
  )
}

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; link Xuất Excel dùng bộ lọc đã áp dụng', async () => {
  setViewport(1440)
  mockList()
  const { user } = renderWithProviders(<ScoresTab />, {
    me: staff,
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  expect(await screen.findByText('P101')).toBeInTheDocument()
  const before = calls.length
  await user.type(screen.getByLabelText('Đối tượng'), 'P1')
  expect(calls.length).toBe(before)
  expect(screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')).not.toContain(
    'q=P1'
  )
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(calls.at(-1)?.get('q')).toBe('P1'))
  expect(calls.at(-1)?.get('page')).toBe('1')
  await waitFor(() =>
    expect(screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')).toContain(
      '/api/v1/discipline/scores/export?'
    )
  )
  expect(screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')).toContain('q=P1')
})

it('đổi trang gửi page=2', async () => {
  setViewport(1440)
  mockList([row], 31)
  const { user } = renderWithProviders(<ScoresTab />, {
    me: staff,
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  await screen.findByText('P101')
  await user.click(document.querySelector('.ant-pagination-item-2 a')!)
  await waitFor(() => expect(calls.at(-1)?.get('page')).toBe('2'))
})

it('học sinh: không có cột Người chấm, ô lọc Lớp/Người chấm; Đề nghị chỉ trên dòng canAppeal', async () => {
  setViewport(1440)
  mockList([
    { ...row, id: 'e1', canAppeal: true, scorerName: null },
    { ...row, id: 'e2', targetName: 'P102', canAppeal: false, scorerName: null }
  ])
  renderWithProviders(<ScoresTab />, { me: student, route: '/ne-nep/tong-ket/chi-tiet' })
  await screen.findByText('P102')
  expect(screen.queryByRole('columnheader', { name: 'Người chấm' })).toBeNull()
  expect(screen.queryByLabelText('Người chấm')).toBeNull()
  expect(screen.queryByLabelText('Lớp')).toBeNull()
  expect(screen.getAllByRole('button', { name: 'Đề nghị xem lại' })).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Sửa' })).toBeNull()
  expect(rowDeleteButtons()).toHaveLength(0)
})

it('gửi đề nghị xem lại đúng body', async () => {
  setViewport(1440)
  mockList([{ ...row, canAppeal: true, scorerName: null }])
  let body: unknown
  server.use(
    http.post('*/api/v1/appeals', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(open)
    })
  )
  const { user } = renderWithProviders(<ScoresTab />, {
    me: student,
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  await user.click(await screen.findByRole('button', { name: 'Đề nghị xem lại' }))
  await user.type(await screen.findByLabelText('Lý do'), 'Đã dọn rồi')
  await user.click(screen.getByRole('button', { name: 'Gửi đề nghị' }))
  await waitFor(() => expect(body).toEqual({ evaluationId: 'e1', reason: 'Đã dọn rồi' }))
})

it('rút đề nghị khi canWithdraw', async () => {
  setViewport(1440)
  mockList([{ ...row, appeal: open }])
  let withdrawn = 0
  server.use(
    http.delete('*/api/v1/appeals/a1', () => {
      withdrawn++
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<ScoresTab />, {
    me: student,
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  await user.click(await screen.findByRole('button', { name: 'Rút đề nghị' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(withdrawn).toBe(1))
})

it('GV nề nếp: Sửa gửi PATCH', async () => {
  setViewport(1440)
  mockList([{ ...row, canEdit: true, canDelete: true }])
  let patch: unknown
  server.use(
    http.patch('*/api/v1/evaluations/e1', async ({ request }) => {
      patch = await request.json()
      return HttpResponse.json({})
    })
  )
  const { user } = renderWithProviders(<ScoresTab />, {
    me: staff,
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  await user.click(await screen.findByRole('button', { name: 'Sửa' }))
  await user.click(await screen.findByRole('checkbox', { name: 'Chọn V1' }))
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() =>
    expect(patch).toEqual({
      levels: [{ levelId: 'l1', quantity: 0 }],
      extra: null,
      note: 'Hơi bẩn'
    })
  )
})

it('GV nề nếp: Xóa hỏi xác nhận rồi DELETE', async () => {
  setViewport(1440)
  mockList([{ ...row, canEdit: true, canDelete: true }])
  let deleted = 0
  server.use(
    http.delete('*/api/v1/evaluations/e1', () => {
      deleted++
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<ScoresTab />, {
    me: staff,
    route: '/ne-nep/tong-ket/chi-tiet'
  })
  await screen.findByRole('button', { name: 'Sửa' })
  await user.click(rowDeleteButtons()[0]!)
  expect(deleted).toBe(0)
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(deleted).toBe(1))
})

it('điện thoại 375: hiện thẻ, không có bảng', async () => {
  setViewport(375)
  mockList()
  renderWithProviders(<ScoresTab />, { me: staff, route: '/ne-nep/tong-ket/chi-tiet' })
  const card = (await screen.findByText(/P101 ·/)).closest('.ant-card') as HTMLElement
  expect(screen.queryByRole('table')).toBeNull()
  expect(within(card).getByText('Hơi bẩn')).toBeInTheDocument()
})
