import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { MyEvaluationPage } from '../../src/pages/staff-eval/MyEvaluationPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { evaluation, meWith, mine, task } from './fixtures'

const me = meWith('TEACHER', { selfEvaluate: true })
let posts: { url: string; body: unknown }[] = []

function serve(ev = evaluation()) {
  server.use(
    http.get('*/api/v1/staff-eval/mine', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month') ?? '2026-12'
      return HttpResponse.json(mine(ev ? { ...ev, month } : null, { month }))
    }),
    http.post('*/api/v1/staff-eval/evaluations/:id/:action', async ({ request }) => {
      posts.push({ url: request.url, body: await request.json() })
      return HttpResponse.json(ev)
    }),
    http.put('*/api/v1/staff-eval/evaluations/:id/self', async ({ request }) => {
      posts.push({ url: request.url, body: await request.json() })
      return HttpResponse.json({ ...ev, revision: ev.revision + 1 })
    })
  )
}
beforeEach(() => {
  posts = []
  setViewport(1440)
})

const stat = (title: string) => screen.getByText(title).closest('.ant-statistic') as HTMLElement

it('nhập số thật: 100% tự bằng số hoàn thành và điểm tạm tính cập nhật ngay', async () => {
  serve()
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  const done = await screen.findByLabelText('Hoàn thành: Dạy học trên lớp')
  await user.type(done, '90')
  expect(await screen.findAllByText('90')).not.toHaveLength(0)
  // a = b = c = 93,75% => Tiêu chí 2 = 65,63 (chưa chấm tiêu chí chung nên Tiêu chí 1 = 0)
  await waitFor(() => expect(within(stat('Tiêu chí 2')).getByText('65,63')).toBeInTheDocument())
  expect(within(stat('Tiêu chí 1')).getByText('0')).toBeInTheDocument()
  // Sai sót: mở các ô 75/50/25 và 100% tự trừ đi
  await user.click(screen.getByRole('button', { name: 'Có sai sót: Dạy học trên lớp' }))
  const q75 = screen.getByLabelText('Số việc chất lượng 75%: Dạy học trên lớp')
  await user.clear(q75)
  await user.type(q75, '6')
  expect(screen.getAllByText(/Đạt 100%/)[0]).toHaveTextContent('84')
  await user.clear(q75)
  await user.type(q75, '95')
  expect(screen.getAllByText(/Đạt 100%/)[0]).toHaveTextContent('0')
  expect(screen.getByRole('alert')).toHaveTextContent('lớn hơn số hoàn thành')
})

it('chọn mức tiêu chí cập nhật Tiêu chí 1; mức có khoảng hiện ô điểm bước 0,25', async () => {
  serve()
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await screen.findByLabelText('Hoàn thành: Dạy học trên lớp')
  const group = within(screen.getByTestId('criterion-II.1'))
  await user.click(group.getAllByRole('radio')[0]!)
  await waitFor(() => expect(within(stat('Tiêu chí 1')).getByText('2,5')).toBeInTheDocument())
  await user.click(group.getAllByRole('radio')[4]!)
  const score = screen.getByLabelText('Điểm tiêu chí II.1')
  expect(score).toHaveAttribute('aria-valuemax', '0.5')
  expect(score).toHaveAttribute('step', '0.25')
})

it('thiếu mục thì không nộp được và nêu tên', async () => {
  serve()
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await screen.findByLabelText('Hoàn thành: Dạy học trên lớp')
  await user.click(screen.getByRole('button', { name: 'Nộp phiếu' }))
  const dlg = await screen.findByRole('dialog')
  expect(dlg).toHaveTextContent('Chưa thể nộp phiếu')
  expect(dlg).toHaveTextContent('Tiêu chí I.1')
  expect(dlg).toHaveTextContent('Dạy học trên lớp')
  // (lượt tự lưu muộn của test trước có thể rơi vào đây: chỉ cần chưa nộp)
  expect(posts.filter((p) => p.url.endsWith('/submit'))).toHaveLength(0)
})

it('chưa được giao việc: nói rõ và vẫn đọc được 10 tiêu chí', async () => {
  serve(null as never)
  server.use(http.get('*/api/v1/staff-eval/mine', () => HttpResponse.json(mine(null))))
  renderWithProviders(<MyEvaluationPage />, { me })
  expect(await screen.findByText('Tổ trưởng chưa giao việc tháng này')).toBeInTheDocument()
  // Chỉ đọc: đủ câu chữ các mức nhưng không có radio bị mờ
  expect(screen.queryAllByRole('radio')).toHaveLength(0)
  expect(
    within(screen.getByTestId('criterion-I.1')).getAllByText(/Mức \d/).length
  ).toBeGreaterThanOrEqual(5)
})

it('điện thoại: bảng việc thành thẻ, không có bảng', async () => {
  setViewport(375)
  serve(evaluation({ tasks: [task(), task({ id: 'k2', name: 'Chủ nhiệm lớp' })] }))
  renderWithProviders(<MyEvaluationPage />, { me })
  await screen.findAllByTestId('task-card')
  expect(screen.getAllByTestId('task-card')).toHaveLength(2)
  expect(screen.queryByRole('columnheader', { name: 'Hoàn thành' })).toBeNull()
})

it('sau khi được duyệt hiện ba cột điểm', async () => {
  const totals = {
    common: 28,
    work: 60,
    total: 88,
    a: 1,
    b: 1,
    c: 1,
    d: null,
    rank: 'GOOD' as const
  }
  const stage = (t: typeof totals) => ({
    criteria: [],
    tasks: [],
    orgPct: null,
    unityPct: null,
    comment: '',
    changeReason: null,
    totals: t,
    savedByName: 'x',
    savedAt: '2026-12-31T00:00:00Z'
  })
  serve(
    evaluation({
      status: 'APPROVED',
      stages: {
        SELF: stage(totals),
        TEAM: stage({ ...totals, total: 85 }),
        FINAL: stage({ ...totals, total: 84 })
      },
      actions: { ...evaluation().actions, editSelf: false, propose: false }
    })
  )
  renderWithProviders(<MyEvaluationPage />, { me })
  const box = await screen.findByTestId('result-columns')
  const heads = within(box)
    .getAllByRole('columnheader')
    .map((h) => h.textContent)
  expect(heads).toEqual(expect.arrayContaining(['Tự chấm', 'Tổ', 'Hiệu trưởng']))
  expect(within(box).getByText('85')).toBeInTheDocument()
  expect(within(box).getByText('84')).toBeInTheDocument()
})

it('lưu nháp gửi baseRevision và số thật', async () => {
  serve()
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText('Hoàn thành: Dạy học trên lớp'), '90')
  await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
  // Máy chậm thì tự lưu (4 giây) có thể chạy trước: chỉ cần có lần ghi đúng số liệu.
  await waitFor(() => expect(posts.length).toBeGreaterThanOrEqual(1))
  const body = posts[0]!.body as { baseRevision: number; tasks: { done: number; q100: number }[] }
  expect(body.baseRevision).toBe(3)
  expect(body.tasks[0]).toMatchObject({ done: 90, q100: 90 })
})

it('lịch sử: tháng không đánh giá ghi "Không đánh giá", không ghi "Chưa nộp"', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/mine', () =>
      HttpResponse.json(
        mine(evaluation(), {
          history: [
            { id: 'h1', month: '2026-12', status: 'DRAFT', excluded: false, total: null, rank: null },
            { id: 'h2', month: '2026-07', status: 'DRAFT', excluded: true, total: null, rank: null }
          ]
        })
      )
    )
  )
  renderWithProviders(<MyEvaluationPage />, { me })
  const table = within((await screen.findByText('Lịch sử các tháng')).closest('.ant-card') as HTMLElement)
  const july = table.getByRole('link', { name: 'Tháng 07/2026' }).closest('tr') as HTMLElement
  expect(july).toHaveTextContent('Không đánh giá')
  expect(july).not.toHaveTextContent('Chưa nộp')
  const dec = table.getByRole('link', { name: 'Tháng 12/2026' }).closest('tr') as HTMLElement
  expect(dec).toHaveTextContent('Chưa nộp')
})

it('phiếu quản lý: mục đ, e chưa chọn thì ghi rõ đang tạm tính 100%', async () => {
  serve(evaluation({ formula: 'MANAGER', managedPct: null }))
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  const org = await screen.findByText(/đ\) Khả năng tổ chức triển khai/)
  expect(org).toHaveTextContent('chưa chọn, điểm tạm tính coi như 100%')
  await user.click(within(screen.getByRole('radiogroup', { name: /Khả năng tổ chức triển khai/ })).getByLabelText('50%'))
  expect(screen.getByText(/đ\) Khả năng tổ chức triển khai/)).not.toHaveTextContent('chưa chọn')
  expect(screen.getByText(/e\) Năng lực tập hợp/)).toHaveTextContent('chưa chọn')
})
