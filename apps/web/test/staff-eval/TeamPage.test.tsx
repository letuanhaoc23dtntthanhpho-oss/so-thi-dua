import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { TeamPage } from '../../src/pages/staff-eval/TeamPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { meWith, row } from './fixtures'

let approved: unknown[] = []
beforeEach(() => {
  approved = []
  setViewport(1440)
  server.use(
    http.get('*/api/v1/staff-eval/rows', () =>
      HttpResponse.json({
        month: '2026-12',
        departments: [{ id: 'd1', name: 'Tự nhiên 1' }],
        teamDeadline: '2027-01-04T17:00:00.000Z',
        rows: [
          row({ userId: 'u1', fullName: 'An', evaluationId: 'e1', revision: 2 }),
          row({ userId: 'u2', fullName: 'Bình', evaluationId: 'e2', revision: 5 }),
          row({
            userId: 'u3',
            fullName: 'Cúc',
            evaluationId: 'e3',
            revision: 1,
            canApprove: false
          }),
          row({
            userId: 'u4',
            fullName: 'Dung',
            evaluationId: null,
            revision: null,
            status: null,
            canOpen: false
          })
        ]
      })
    ),
    http.post('*/api/v1/staff-eval/approve', async ({ request }) => {
      approved.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    })
  )
})

it('Hiệu trưởng chọn nhiều dòng để duyệt, chỉ dòng canApprove, xác nhận kèm số người', async () => {
  const me = meWith('PRINCIPAL', { reviewStaff: true, approveStaffEval: true })
  const { user } = renderWithProviders(<TeamPage />, { me })
  await screen.findByText('An')
  expect(screen.queryByLabelText('Chọn duyệt Cúc')).toBeNull()
  expect(screen.queryByLabelText('Chọn duyệt Dung')).toBeNull()
  await user.click(screen.getByLabelText('Chọn duyệt An'))
  await user.click(screen.getByLabelText('Chọn duyệt Bình'))
  await user.click(screen.getByRole('button', { name: 'Duyệt 2 phiếu đã chọn' }))
  const dlg = await screen.findByRole('dialog')
  expect(dlg).toHaveTextContent('Duyệt 2 phiếu?')
  await user.click(screen.getByRole('button', { name: 'Duyệt 2 phiếu' }))
  await waitFor(() => expect(approved).toHaveLength(1))
  expect(approved[0]).toEqual({
    items: [
      { id: 'e1', baseRevision: 2 },
      { id: 'e2', baseRevision: 5 }
    ]
  })
})

it('tiến độ đã nộp x/y và nút Đánh giá mở phiếu', async () => {
  const me = meWith('TEACHER', { reviewStaff: true })
  const { router, user } = renderWithProviders(<TeamPage />, { me })
  await screen.findByText('An')
  // 3 người đã nộp / 4 (Dung chưa có phiếu)
  expect(screen.getByText('Đã nộp 3/4')).toBeInTheDocument()
  expect(screen.queryByLabelText('Chọn duyệt An')).toBeNull()
  const open = screen.getAllByRole('button', { name: 'Đánh giá' })
  expect(open).toHaveLength(3)
  await user.click(open[0]!)
  await waitFor(() => expect(router.state.location.pathname).toBe('/danh-gia/phieu/e1'))
})

it('Tiến độ nộp (chỉ quyền cấu hình): bỏ cột điểm, xếp loại, chọn và thao tác', async () => {
  const me = meWith('ADMIN', { manageStaffEvalConfig: true })
  renderWithProviders(<TeamPage progressOnly />, { me })
  await screen.findByText('An')
  for (const h of ['Tự chấm', 'Tổ chấm', 'Hiệu trưởng', 'Xếp loại', 'Chọn', 'Thao tác'])
    expect(screen.queryByRole('columnheader', { name: h })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Đánh giá' })).toBeNull()
  expect(screen.getByText('Đã nộp 3/4')).toBeInTheDocument()
})
