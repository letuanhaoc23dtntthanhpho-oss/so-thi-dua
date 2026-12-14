import { http, HttpResponse } from 'msw'
import { act, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { beforeEach, expect, it } from 'vitest'
import type { StaffEvalSummariesDto } from '@sotd/shared'
import { SummaryPage } from '../../src/pages/staff-eval/SummaryPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { meWith } from './fixtures'
import { decision, sumRow, summaries } from './summary-fixtures'

const failedMonths = [
  { month: '2026-10', state: 'APPROVED', total: 85, rank: 'GOOD' },
  { month: '2026-11', state: 'APPROVED', total: 80, rank: 'FAILED' },
  { month: '2026-12', state: 'APPROVED', total: 85, rank: 'GOOD' }
] as const

const EXCELLENT = 'Hoàn thành xuất sắc nhiệm vụ'
const COMPLETED = 'Hoàn thành nhiệm vụ'
const principal = () => meWith('PRINCIPAL', { reviewStaff: true, approveStaffEval: true })

let body: StaffEvalSummariesDto
let gets = 0
let posts: { path: string; body: unknown }[] = []
let decideReplies: Response[] = []

const mockApi = () =>
  server.use(
    http.get('*/api/v1/staff-eval/summaries', () => {
      gets++
      return HttpResponse.json(body)
    }),
    http.post('*/api/v1/staff-eval/summaries/decide', async ({ request }) => {
      posts.push({ path: 'decide', body: await request.json() })
      return decideReplies.shift() ?? new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/v1/staff-eval/summaries/undecide', async ({ request }) => {
      posts.push({ path: 'undecide', body: await request.json() })
      return new HttpResponse(null, { status: 204 })
    })
  )

beforeEach(() => {
  setViewport(1440)
  gets = 0
  posts = []
  decideReplies = []
  body = summaries([
    sumRow('a', { suggestion: { rank: 'GOOD', note: 'QUOTA' } }),
    sumRow('b', { average: 80, scoreRank: 'GOOD', suggestion: { rank: 'GOOD', note: null } })
  ])
  mockApi()
})

/** Mở ô chọn mức rồi bấm một lựa chọn trong danh sách thả xuống. */
async function choose(user: UserEvent, label: string, option: string) {
  await user.click(screen.getByLabelText(label))
  const item = await waitFor(() => {
    const el = document.querySelector<HTMLElement>(`.ant-select-item-option[title="${option}"]`)
    if (!el) throw new Error('chưa có lựa chọn')
    return el
  })
  await user.click(item)
}

it('mặc định chọn đúng mức gợi ý và chốt gửi lý do null', async () => {
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  expect(screen.getByLabelText('Chọn mức cho Người a').closest('.ant-select')).toHaveTextContent(
    'Tốt'
  )
  expect(screen.getByText(/Gợi ý: Tốt \(Hết chỉ tiêu xuất sắc\)/)).toBeInTheDocument()
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  await user.click(screen.getByRole('button', { name: 'Chốt 1 người' }))
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chốt 1 người' })
  )
  await waitFor(() => expect(posts).toHaveLength(1))
  expect(posts[0]!.body).toEqual({
    period: expect.stringMatching(/^\d{4}-Q[1-4]$/),
    items: [{ userId: 'a', rank: 'GOOD', average: 93, reason: null }],
    acceptOverQuota: false
  })
})

it('chọn mức khác gợi ý mà thiếu lý do thì không gửi được', async () => {
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  expect(screen.queryByLabelText('Lý do chọn mức khác gợi ý cho Người a')).toBeNull()
  await choose(user, 'Chọn mức cho Người a', EXCELLENT)
  expect(screen.getByLabelText('Lý do chọn mức khác gợi ý cho Người a')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  await user.click(screen.getByRole('button', { name: 'Chốt 1 người' }))
  expect(await screen.findByText(/Cần ghi lý do cho: Người a/)).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(posts).toHaveLength(0)
})

it('mức cao hơn mức theo điểm bị khóa', async () => {
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người b')
  await user.click(screen.getByLabelText('Chọn mức cho Người b'))
  await waitFor(() =>
    expect(document.querySelector(`.ant-select-item-option[title="${EXCELLENT}"]`)).toHaveClass(
      'ant-select-item-option-disabled'
    )
  )
  expect(document.querySelector(`.ant-select-item-option[title="${COMPLETED}"]`)).not.toHaveClass(
    'ant-select-item-option-disabled'
  )
})

it('thẻ chỉ tiêu đổi theo lựa chọn chưa lưu', async () => {
  body = summaries(
    ['a', 'b', 'c', 'd', 'e'].map((k) =>
      sumRow(k, {
        scoreRank: k === 'a' ? 'EXCELLENT' : 'GOOD',
        suggestion: { rank: 'GOOD', note: null }
      })
    )
  )
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  const card = await screen.findByTestId('quota-Toàn trường')
  expect(card).toHaveTextContent('0/0')
  expect(within(card).queryByText('Vượt chỉ tiêu')).toBeNull()
  await choose(user, 'Chọn mức cho Người a', EXCELLENT)
  expect(screen.getByTestId('quota-Toàn trường')).toHaveTextContent('1/0')
  expect(
    within(screen.getByTestId('quota-Toàn trường')).getByText('Vượt chỉ tiêu')
  ).toBeInTheDocument()
})

it('409 quota_exceeded: hỏi lại rồi gửi lại với acceptOverQuota', async () => {
  decideReplies = [
    HttpResponse.json(
      {
        error: {
          code: 'quota_exceeded',
          message: 'Vượt chỉ tiêu xuất sắc',
          details: {
            scopes: [{ name: 'Toàn trường', size: 2, goodOrAbove: 2, max: 0, excellent: 1 }]
          }
        }
      },
      { status: 409 }
    ) as Response
  ]
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  await user.click(screen.getByRole('button', { name: 'Chốt 1 người' }))
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chốt 1 người' })
  )
  const dlg = await screen.findByText('Vượt chỉ tiêu xuất sắc', {
    selector: '.ant-modal-confirm-title'
  })
  expect(dlg).toBeInTheDocument()
  expect(screen.getByText(/Toàn trường: 1 người xuất sắc, tối đa 0/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Vẫn chốt' }))
  await waitFor(() => expect(posts).toHaveLength(2))
  expect((posts[0]!.body as { acceptOverQuota: boolean }).acceptOverQuota).toBe(false)
  expect((posts[1]!.body as { acceptOverQuota: boolean }).acceptOverQuota).toBe(true)
  expect((posts[1]!.body as { items: unknown[] }).items).toEqual(
    (posts[0]!.body as { items: unknown[] }).items
  )
})

it('lựa chọn chưa lưu còn sau khi dữ liệu làm tươi', async () => {
  const { user, queryClient } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  await choose(user, 'Chọn mức cho Người a', EXCELLENT)
  await user.type(screen.getByLabelText('Lý do chọn mức khác gợi ý cho Người a'), 'Thành tích tốt')
  const before = gets
  await act(() => queryClient.invalidateQueries({ queryKey: ['staff-eval'] }))
  await waitFor(() => expect(gets).toBeGreaterThan(before))
  expect(screen.getByLabelText('Chọn mức cho Người a').closest('.ant-select')).toHaveTextContent(
    'Xuất sắc'
  )
  expect(screen.getByLabelText('Lý do chọn mức khác gợi ý cho Người a')).toHaveValue(
    'Thành tích tốt'
  )
})

it('kỳ chưa đến hạn chốt: báo tháng, không có ô chọn nhưng vẫn xem tạm tính', async () => {
  body = { ...body, closable: false }
  renderWithProviders(<SummaryPage />, { me: principal() })
  expect(await screen.findByText('Đến tháng 12/2026 mới chốt được')).toBeInTheDocument()
  expect(screen.getByText('Người a')).toBeInTheDocument()
  expect(screen.queryByLabelText('Chọn mức cho Người a')).toBeNull()
  expect(screen.queryByRole('button', { name: /^Chốt \d+ người$/ })).toBeNull()
  expect(screen.getAllByText('93').length).toBeGreaterThan(0)
})

it('tổ trưởng không thấy phần chốt, chỉ tiêu và gợi ý', async () => {
  body = summaries([sumRow('a', { suggestion: null, canDecide: false })])
  renderWithProviders(<SummaryPage />, { me: meWith('TEACHER', { reviewStaff: true }) })
  await screen.findByText('Người a')
  expect(screen.queryByRole('columnheader', { name: 'Chọn mức' })).toBeNull()
  expect(screen.queryByRole('columnheader', { name: 'Gợi ý' })).toBeNull()
  expect(screen.queryByRole('button', { name: /Chốt/ })).toBeNull()
  expect(screen.queryByText('Chỉ tiêu của kỳ này')).toBeNull()
  expect(screen.queryByTestId('quota-Toàn trường')).toBeNull()
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toBeInTheDocument()
})

it('kết quả đã chốt kèm nhãn điểm đã đổi và Bỏ chốt cần lý do', async () => {
  body = summaries([
    sumRow('a', {
      decision: decision('GOOD', { outdated: true, reason: 'Vượt chỉ tiêu' }),
      canDecide: false
    })
  ])
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Dữ liệu tháng đã đổi sau khi chốt')
  expect(screen.getByText('Lý do: Vượt chỉ tiêu')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Bỏ chốt Người a' }))
  const dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByText('Lý do được lưu trong nhật ký của hệ thống.')).toBeInTheDocument()
  await user.click(within(dlg).getByRole('button', { name: 'Bỏ chốt' }))
  expect(await screen.findByText('Vui lòng ghi lý do')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Lý do bỏ chốt'), 'Sửa điểm')
  await user.click(within(dlg).getByRole('button', { name: 'Bỏ chốt' }))
  await waitFor(() => expect(posts).toHaveLength(1))
  expect(posts[0]).toEqual({
    path: 'undecide',
    body: { period: expect.any(String), userId: 'a', reason: 'Sửa điểm' }
  })
})

it('mọi ô nhập và nút có tên cho trình đọc màn hình', async () => {
  renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  const bad = [...document.querySelectorAll('input, textarea, button, a[href]')].filter((el) => {
    const name =
      el.getAttribute('aria-label') ??
      el.textContent?.trim() ??
      (el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : '')
    const hasLabel =
      !!name || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label')
    return !hasLabel && el.getAttribute('type') !== 'hidden'
  })
  expect(bad.map((e) => e.outerHTML)).toEqual([])
})

it('thẻ chỉ tiêu thu thành nút Chỉnh chỉ tiêu mở hộp thoại', async () => {
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  expect(screen.queryByText('Chỉ tiêu của kỳ này')).toBeNull()
  await user.click(screen.getByRole('button', { name: /Chỉnh chỉ tiêu/ }))
  const dlg = await screen.findByRole('dialog')
  expect(within(dlg).getByText('Chỉ tiêu của kỳ này')).toBeInTheDocument()
  expect(within(dlg).getByLabelText('Tỷ lệ xuất sắc tối đa')).toBeInTheDocument()
})

const confirmChot = async (user: UserEvent, n = 1) => {
  await user.click(screen.getByRole('button', { name: `Chốt ${n} người` }))
  return within(await screen.findByRole('dialog'))
}

it('có tháng không hoàn thành: giữ mức gợi ý vẫn phải ghi lý do; hiện ghi chú gợi ý', async () => {
  body = summaries([
    sumRow('a', {
      months: [...failedMonths],
      scoreRank: 'GOOD',
      suggestion: { rank: 'GOOD', note: 'FAILED_MONTH' }
    }),
    sumRow('b', { scoreRank: 'GOOD', suggestion: { rank: 'GOOD', note: 'HEAD_PENDING' } })
  ])
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  expect(screen.getByText(/Có tháng không hoàn thành nhiệm vụ/)).toBeInTheDocument()
  expect(screen.getByText(/Còn người thuộc quyền chưa duyệt xong phiếu/)).toBeInTheDocument()
  expect(screen.getByLabelText('Lý do chọn mức khác gợi ý cho Người a')).toBeInTheDocument()
  expect(screen.queryByLabelText('Lý do chọn mức khác gợi ý cho Người b')).toBeNull()
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  await user.click(screen.getByRole('button', { name: 'Chốt 1 người' }))
  expect(await screen.findByText(/Cần ghi lý do cho: Người a/)).toBeInTheDocument()
  await user.type(screen.getByLabelText('Lý do chọn mức khác gợi ý cho Người a'), 'Đã khắc phục')
  await user.click(screen.getByRole('button', { name: 'Chốt 1 người' }))
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chốt 1 người' })
  )
  await waitFor(() => expect(posts).toHaveLength(1))
  expect(posts[0]!.body).toMatchObject({
    items: [{ userId: 'a', rank: 'GOOD', reason: 'Đã khắc phục' }]
  })
})

it('máy chủ trả reason_required kèm tên: hiện ô lý do cho đúng người đó', async () => {
  decideReplies = [
    HttpResponse.json(
      {
        error: {
          code: 'reason_required',
          message: 'Cần ghi lý do',
          details: { names: ['Người a'] }
        }
      },
      { status: 422 }
    ) as Response
  ]
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  expect(screen.queryByLabelText('Lý do chọn mức khác gợi ý cho Người a')).toBeNull()
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  await user.click(screen.getByLabelText('Chọn chốt Người b'))
  const dlg = await confirmChot(user, 2)
  await user.click(dlg.getByRole('button', { name: 'Chốt 2 người' }))
  expect(await screen.findByLabelText('Lý do chọn mức khác gợi ý cho Người a')).toBeInTheDocument()
  expect(screen.queryByLabelText('Lý do chọn mức khác gợi ý cho Người b')).toBeNull()
})

it('hộp xác nhận liệt kê Họ tên — mức, số người ngoài bộ lọc tổ và người thiếu phiếu tháng cuối', async () => {
  body = summaries(
    [
      sumRow('a', { suggestion: { rank: 'GOOD', note: 'QUOTA' } }),
      sumRow('b', {
        departmentId: 'd2',
        months: [
          { month: '2026-10', state: 'APPROVED', total: 91, rank: 'EXCELLENT' },
          { month: '2026-12', state: 'NONE', total: null, rank: null }
        ]
      })
    ],
    {
      departments: [
        { id: 'd1', name: 'Tự nhiên 1' },
        { id: 'd2', name: 'Xã hội' }
      ]
    }
  )
  const { user, router } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  await user.click(screen.getByRole('button', { name: /^Chọn tất cả người chốt được/ }))
  await act(() => router.navigate('/__test__?to=d1'))
  await waitFor(() => expect(screen.queryByText('Người b')).toBeNull())
  const dlg = await confirmChot(user, 2)
  const list = dlg.getByRole('list', { name: 'Danh sách người sẽ chốt' })
  expect(within(list).getByText(`Người a — Hoàn thành tốt nhiệm vụ`)).toBeInTheDocument()
  expect(within(list).getByText(`Người b — ${EXCELLENT}`)).toBeInTheDocument()
  expect(list).toHaveStyle({ overflowY: 'auto' })
  expect(dlg.getByText(/1 người/, { selector: 'strong' })).toBeInTheDocument()
  expect(dlg.getByText(/ngoài bộ lọc tổ/)).toBeInTheDocument()
  expect(
    dlg.getByText('Người b chưa có phiếu tháng 12, điểm sẽ không tính tháng này.')
  ).toBeInTheDocument()
})

it('điện thoại: mỗi thẻ có ô chọn riêng và tên người chỉ hiện một lần', async () => {
  setViewport(375)
  const { user } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  expect(screen.getAllByText('Người a')).toHaveLength(1)
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  expect(screen.getByRole('button', { name: 'Chốt 1 người' })).toBeEnabled()
})

it('còn mức khác gợi ý mà rời trang thì hỏi trước; không có gì chưa chốt thì đi thẳng', async () => {
  const { user, router } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  await act(() => router.navigate('/danh-gia/phieu-cua-toi'))
  await waitFor(() => expect(router.state.location.pathname).not.toBe('/__test__'))
  await act(() => router.navigate('/__test__'))
  await screen.findByText('Người a')
  await choose(user, 'Chọn mức cho Người a', EXCELLENT)
  await act(() => void router.navigate('/danh-gia/phieu-cua-toi'))
  expect((await screen.findAllByText('Bỏ các thay đổi chưa lưu?')).length).toBeGreaterThan(0)
  expect(router.state.location.pathname).toBe('/__test__')
  await user.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }))
  expect(router.state.location.pathname).toBe('/__test__')
  // Đổi bộ lọc tổ (cùng trang) không bị chặn.
  await act(() => router.navigate('/__test__?to=d1'))
  expect(router.state.location.search).toBe('?to=d1')
})

it('đang hiện dữ liệu kỳ cũ trong lúc tải kỳ mới: bảng mờ, không chọn, không chốt', async () => {
  let release: () => void = () => undefined
  const gate = new Promise<void>((r) => (release = r))
  server.use(
    http.get('*/api/v1/staff-eval/summaries', async ({ request }) => {
      if (new URL(request.url).searchParams.get('period') === '2025-Q1') await gate
      return HttpResponse.json(body)
    })
  )
  const { user, router } = renderWithProviders(<SummaryPage />, { me: principal() })
  await screen.findByText('Người a')
  await user.click(screen.getByLabelText('Chọn chốt Người a'))
  expect(screen.getByRole('button', { name: 'Chốt 1 người' })).toBeEnabled()
  await act(() => router.navigate('/__test__?ky=2025-Q1'))
  await waitFor(() => expect(screen.getByLabelText('Chọn chốt Người a')).toBeDisabled())
  expect(screen.getByRole('button', { name: /^Chốt \d+ người$/ })).toBeDisabled()
  expect(screen.getByLabelText('Chọn mức cho Người a')).toBeDisabled()
  expect(document.querySelector('[aria-busy="true"]')).toHaveStyle({ opacity: '0.5' })
  release()
  await waitFor(() => expect(screen.getByLabelText('Chọn chốt Người a')).toBeEnabled())
})
