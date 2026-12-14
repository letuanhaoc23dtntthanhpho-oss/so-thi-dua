import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import type { MyStaffEvalAppealsDto, StaffEvalAppealDto } from '@sotd/shared'
import { AppealSection } from '../../src/pages/staff-eval/AppealSection'
import { AppealsPage } from '../../src/pages/staff-eval/AppealsPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { meWith } from './fixtures'

const appeal = (over: Partial<StaffEvalAppealDto> = {}): StaffEvalAppealDto => ({
  id: 'a1',
  target: { kind: 'EVALUATION', evaluationId: 'e1', month: '2026-12' },
  userId: 'u1',
  fullName: 'Nguyễn Thị Hoa',
  departmentName: 'Tự nhiên 1',
  content: 'Em đề nghị xem lại điểm tiến độ',
  createdAt: '2027-01-05T03:00:00.000Z',
  dueAt: '2027-01-16T17:00:00.000Z',
  overdue: false,
  status: 'OPEN',
  reply: null,
  resolvedByName: null,
  resolvedAt: null,
  ...over
})
const mineDto = (over: Partial<MyStaffEvalAppealsDto> = {}): MyStaffEvalAppealsDto => ({
  items: [],
  open: [],
  ...over
})
const serveMine = (dto: MyStaffEvalAppealsDto) =>
  server.use(http.get('*/api/v1/staff-eval/appeals/mine', () => HttpResponse.json(dto)))

const EVAL = { kind: 'EVALUATION', evaluationId: 'e1' } as const
const me = meWith('TEACHER', { selfEvaluate: true })

beforeEach(() => setViewport(1440))

it('trong hạn: nút Gửi kiến nghị kèm hạn, gửi nội dung đúng mục tiêu', async () => {
  let sent: unknown = null
  serveMine(
    mineDto({
      open: [
        {
          target: { kind: 'EVALUATION', evaluationId: 'e1', month: '2026-12' },
          deadline: '2027-01-08T17:00:00.000Z'
        }
      ]
    })
  )
  server.use(
    http.post('*/api/v1/staff-eval/appeals', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json(appeal(), { status: 201 })
    })
  )
  const { user } = renderWithProviders(<AppealSection match={EVAL} />, { me })
  await screen.findByText(/Còn gửi được đến hết ngày 08\/01\/2027/)
  await user.click(screen.getByRole('button', { name: 'Gửi kiến nghị' }))
  const dlg = await screen.findByRole('dialog')
  // bỏ trống thì báo lỗi, không gửi
  await user.click(within(dlg).getByRole('button', { name: 'Gửi kiến nghị' }))
  expect(await within(dlg).findByText('Vui lòng ghi nội dung kiến nghị')).toBeInTheDocument()
  expect(sent).toBeNull()
  await user.type(within(dlg).getByLabelText('Nội dung kiến nghị'), '  Xin xem lại  ')
  await user.click(within(dlg).getByRole('button', { name: 'Gửi kiến nghị' }))
  await waitFor(() => expect(sent).not.toBeNull())
  expect(sent).toEqual({
    target: { kind: 'EVALUATION', evaluationId: 'e1' },
    content: 'Xin xem lại'
  })
})

it('xếp loại: gửi theo summaryId của mục còn hạn', async () => {
  let sent: unknown = null
  serveMine(
    mineDto({
      open: [
        {
          target: { kind: 'SUMMARY', summaryId: 's9', period: '2026-Q4' },
          deadline: '2027-01-20T17:00:00.000Z'
        }
      ]
    })
  )
  server.use(
    http.post('*/api/v1/staff-eval/appeals', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json(appeal(), { status: 201 })
    })
  )
  const { user } = renderWithProviders(
    <AppealSection match={{ kind: 'SUMMARY', period: '2026-Q4' }} />,
    { me }
  )
  await user.click(await screen.findByRole('button', { name: 'Gửi kiến nghị' }))
  const dlg = await screen.findByRole('dialog')
  expect(dlg).toHaveTextContent('Xếp loại Quý IV năm 2026')
  await user.type(within(dlg).getByLabelText('Nội dung kiến nghị'), 'Sai số tháng')
  await user.click(within(dlg).getByRole('button', { name: 'Gửi kiến nghị' }))
  await waitFor(() => expect(sent).not.toBeNull())
  expect(sent).toEqual({ target: { kind: 'SUMMARY', summaryId: 's9' }, content: 'Sai số tháng' })
})

it('hết hạn hoặc đã gửi: không có nút gửi; đọc được nội dung, trạng thái và câu trả lời', async () => {
  serveMine(
    mineDto({
      items: [
        appeal({
          status: 'ACCEPTED',
          reply: 'Đã xem xét, mở lại phiếu',
          resolvedByName: 'Hoàng Trọng Hưng',
          resolvedAt: '2027-01-08T02:00:00.000Z'
        })
      ]
    })
  )
  renderWithProviders(<AppealSection match={EVAL} />, { me })
  expect(await screen.findByText('Em đề nghị xem lại điểm tiến độ')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Gửi kiến nghị' })).toBeNull()
  expect(screen.getByText('Đã chấp nhận')).toBeInTheDocument()
  expect(screen.getByText(/Đã xem xét, mở lại phiếu/)).toBeInTheDocument()
  expect(screen.getByText(/Trả lời của Hoàng Trọng Hưng/)).toBeInTheDocument()
})

it('đang chờ trả lời: hiện hạn trả lời; quá hạn ghi rõ', async () => {
  serveMine(mineDto({ items: [appeal({ overdue: true })] }))
  renderWithProviders(<AppealSection match={EVAL} />, { me })
  expect(await screen.findByText('Quá hạn trả lời')).toBeInTheDocument()
  expect(screen.getByText('Hạn trả lời: hết ngày 16/01/2027')).toBeInTheDocument()
})

it('không có gì để hiện (không còn hạn, chưa gửi) thì không hiện khung', async () => {
  serveMine(mineDto())
  renderWithProviders(<AppealSection match={EVAL} />, { me })
  await waitFor(() => expect(screen.queryByTestId('appeal-section')).toBeNull())
})

it('không lẫn kiến nghị của mục khác', async () => {
  serveMine(
    mineDto({
      items: [appeal({ target: { kind: 'EVALUATION', evaluationId: 'e2', month: '2026-11' } })]
    })
  )
  renderWithProviders(<AppealSection match={EVAL} />, { me })
  await waitFor(() => expect(screen.queryByTestId('appeal-section')).toBeNull())
  expect(screen.queryByText('Em đề nghị xem lại điểm tiến độ')).toBeNull()
})

// ---------- Hiệu trưởng ----------

const principal = meWith('PRINCIPAL', { approveStaffEval: true, reviewStaff: true })
function serveList(items: StaffEvalAppealDto[], seen: string[] = []) {
  server.use(
    http.get('*/api/v1/staff-eval/appeals', ({ request }) => {
      seen.push(new URL(request.url).searchParams.get('status') ?? '')
      return HttpResponse.json({ items, total: items.length })
    })
  )
}

it('Hiệu trưởng: danh sách chờ trả lời, quá hạn ghi rõ, link tới phiếu và bảng xếp loại, tab Tất cả', async () => {
  const seen: string[] = []
  serveList(
    [
      appeal({ id: 'a1', overdue: true }),
      appeal({
        id: 'a2',
        fullName: 'Trần Văn Ba',
        target: { kind: 'SUMMARY', summaryId: 's1', period: '2026-Q4' }
      })
    ],
    seen
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: principal })
  expect(await screen.findByText('Nguyễn Thị Hoa')).toBeInTheDocument()
  expect(screen.getByText(/16\/01\/2027 \(quá hạn\)/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Phiếu tháng 12/2026' })).toHaveAttribute(
    'href',
    '/danh-gia/phieu/e1'
  )
  expect(screen.getByRole('link', { name: 'Xếp loại Quý IV năm 2026' })).toHaveAttribute(
    'href',
    '/danh-gia/xep-loai?ky=2026-Q4'
  )
  await user.click(screen.getByText('Tất cả'))
  await waitFor(() => expect(seen).toContain('ALL'))
  expect(seen[0]).toBe('OPEN')
})

it('Hiệu trưởng chấp nhận: nói rõ phiếu mở lại, bắt buộc có trả lời, gửi accepted=true', async () => {
  const posted: unknown[] = []
  serveList([appeal()])
  server.use(
    http.post('*/api/v1/staff-eval/appeals/a1/resolve', async ({ request }) => {
      posted.push(await request.json())
      return HttpResponse.json(appeal({ status: 'ACCEPTED' }))
    })
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: principal })
  await screen.findByText('Nguyễn Thị Hoa')
  await user.click(screen.getByRole('button', { name: 'Trả lời' }))
  const dlg = await screen.findByRole('dialog')
  await user.click(within(dlg).getByRole('button', { name: 'Gửi trả lời' }))
  expect(
    await within(dlg).findByText('Vui lòng chọn Chấp nhận hoặc Không chấp nhận')
  ).toBeInTheDocument()
  expect(posted).toHaveLength(0)
  await user.click(within(dlg).getByRole('radio', { name: 'Chấp nhận' }))
  expect(
    within(dlg).getByText('Phiếu sẽ được mở lại để sửa điểm và duyệt lại.')
  ).toBeInTheDocument()
  await user.click(within(dlg).getByRole('button', { name: 'Gửi trả lời' }))
  expect(await within(dlg).findByText('Vui lòng ghi nội dung trả lời')).toBeInTheDocument()
  await user.type(within(dlg).getByLabelText('Nội dung trả lời'), 'Đồng ý, sẽ chấm lại')
  await user.click(within(dlg).getByRole('button', { name: 'Gửi trả lời' }))
  await waitFor(() => expect(posted).toHaveLength(1))
  expect(posted[0]).toEqual({ accepted: true, reply: 'Đồng ý, sẽ chấm lại' })
})

it('Hiệu trưởng từ chối kiến nghị xếp loại; chấp nhận thì nói kết quả được bỏ chốt', async () => {
  const posted: unknown[] = []
  serveList([appeal({ target: { kind: 'SUMMARY', summaryId: 's1', period: '2026-Q4' } })])
  server.use(
    http.post('*/api/v1/staff-eval/appeals/a1/resolve', async ({ request }) => {
      posted.push(await request.json())
      return HttpResponse.json(appeal({ status: 'REJECTED' }))
    })
  )
  const { user } = renderWithProviders(<AppealsPage />, { me: principal })
  await screen.findByText('Nguyễn Thị Hoa')
  await user.click(screen.getByRole('button', { name: 'Trả lời' }))
  const dlg = await screen.findByRole('dialog')
  await user.click(within(dlg).getByRole('radio', { name: 'Chấp nhận' }))
  expect(within(dlg).getByText('Kết quả xếp loại sẽ được bỏ chốt để chốt lại.')).toBeInTheDocument()
  await user.click(within(dlg).getByRole('radio', { name: 'Không chấp nhận' }))
  await user.type(within(dlg).getByLabelText('Nội dung trả lời'), 'Điểm đúng quy định')
  await user.click(within(dlg).getByRole('button', { name: 'Gửi trả lời' }))
  await waitFor(() => expect(posted).toHaveLength(1))
  expect(posted[0]).toEqual({ accepted: false, reply: 'Điểm đúng quy định' })
})
