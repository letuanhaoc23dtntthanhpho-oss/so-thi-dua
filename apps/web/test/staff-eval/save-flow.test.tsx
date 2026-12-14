import { http, HttpResponse, delay } from 'msw'
import { act, screen, waitFor, within } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { COMMON_CRITERIA, type StaffEvalSelfSaveInput, type StaffEvaluationDto } from '@sotd/shared'
import { AssignPage } from '../../src/pages/staff-eval/AssignPage'
import { EvaluationPage } from '../../src/pages/staff-eval/EvaluationPage'
import { MyEvaluationPage } from '../../src/pages/staff-eval/MyEvaluationPage'
import { draftKey, readDraft } from '../../src/pages/staff-eval/draft-storage'
import { timing } from '../../src/pages/staff-eval/saver'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { assignments, evaluation, meWith, mine, task } from './fixtures'

const L = 'Hoàn thành: Dạy học trên lớp'
const me = meWith('TEACHER', { selfEvaluate: true })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const T = { common: 30, work: 60, total: 90, a: 90, b: 90, c: 90, d: null, rank: 'GOOD' as const }
const result = (done: number) => ({
  taskId: 'k1',
  done,
  q100: done,
  q75: 0,
  q50: 0,
  q25: 0,
  p100: done,
  p75: 0,
  p50: 0,
  p25: 0,
  evidenceUrl: null
})
const crit = () => COMMON_CRITERIA.map((c) => ({ key: c.key, level: 1, score: c.levels[0]!.min }))
const stage = (done: number, over: Record<string, unknown> = {}) => ({
  criteria: crit(),
  tasks: [result(done)],
  orgPct: null,
  unityPct: null,
  comment: '',
  changeReason: null,
  totals: T,
  savedByName: 'a',
  savedAt: '2026-12-31T00:00:00Z',
  ...over
})
const conflict = () =>
  HttpResponse.json(
    { error: { code: 'evaluation_conflict', message: 'Phiếu vừa được cập nhật, hãy tải lại' } },
    { status: 409 }
  )

let ev: StaffEvaluationDto
let puts: Record<string, unknown>[]
let submits: Record<string, unknown>[]
let lag = 0

beforeEach(() => {
  timing.autosaveMs = 150
  timing.retryMs = 400
  sessionStorage.clear()
  setViewport(1440)
  ev = evaluation()
  puts = []
  submits = []
  lag = 0
  server.use(
    http.get('*/api/v1/staff-eval/mine', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month') ?? '2026-12'
      return HttpResponse.json(mine({ ...ev, month }, { month }))
    }),
    http.get('*/api/v1/staff-eval/evaluations/:id', () => HttpResponse.json(ev)),
    http.put('*/api/v1/staff-eval/evaluations/:id/self', async ({ request }) => {
      const b = (await request.json()) as StaffEvalSelfSaveInput
      puts.push(b)
      if (lag) await delay(lag)
      if (b.baseRevision !== ev.revision) return conflict()
      ev = {
        ...ev,
        revision: ev.revision + 1,
        strengths: b.strengths.trim(),
        weaknesses: b.weaknesses.trim(),
        stages: {
          SELF: {
            ...stage(0),
            criteria: b.criteria,
            tasks: b.tasks,
            orgPct: b.orgPct,
            unityPct: b.unityPct
          }
        }
      }
      return HttpResponse.json(ev)
    }),
    http.post('*/api/v1/staff-eval/evaluations/:id/submit', async ({ request }) => {
      const b = (await request.json()) as { baseRevision: number }
      submits.push(b)
      if (b.baseRevision !== ev.revision) return conflict()
      ev = {
        ...ev,
        status: 'SUBMITTED',
        revision: ev.revision + 1,
        actions: { ...ev.actions, editSelf: false }
      }
      return HttpResponse.json(ev)
    })
  )
})
afterEach(() => {
  timing.autosaveMs = 4000
  timing.retryMs = 15000
})

// ---------- A1: không còn vòng lặp lưu ----------
it('A1: chữ thừa khoảng trắng cuối không làm lưu lặp', async () => {
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText('Ưu điểm'), 'Tốt ')
  await sleep(1200)
  const n = puts.length // máy chậm: có thể đã lưu giữa lúc gõ; gõ xong thì phải im
  expect(n).toBeGreaterThanOrEqual(1)
  expect(puts.at(-1)).toMatchObject({ strengths: 'Tốt' })
  await sleep(1200)
  expect(puts).toHaveLength(n)
})
it('A1: chọn tiêu chí không theo thứ tự, mở ô "Có sai sót": chỉ lưu một lần', async () => {
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await screen.findByLabelText(L)
  await user.click(within(screen.getByTestId('criterion-II.1')).getAllByRole('radio')[0]!)
  await user.click(within(screen.getByTestId('criterion-I.1')).getAllByRole('radio')[0]!)
  await user.type(screen.getByLabelText(L), '90')
  await user.click(screen.getByRole('button', { name: 'Có sai sót: Dạy học trên lớp' }))
  await sleep(600)
  const n = puts.length // gõ chậm có thể đã lưu vài lượt; sau đó phải im
  expect(n).toBeGreaterThanOrEqual(1)
  await sleep(1200)
  expect(puts).toHaveLength(n)
  expect(ev.stages.SELF?.criteria).toHaveLength(2)
})
it('A1: có link minh chứng mà chưa nhập số: gửi done = 0 kèm link, vẫn bị coi là chưa khai', async () => {
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText('Link minh chứng: Dạy học trên lớp'), 'https://x.vn')
  await waitFor(() => expect(puts).toHaveLength(1))
  expect((puts[0]!.tasks as { done: number; evidenceUrl: string }[])[0]).toMatchObject({
    done: 0,
    evidenceUrl: 'https://x.vn'
  })
  await sleep(800)
  expect(puts).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Nộp phiếu' }))
  expect(await screen.findByRole('dialog')).toHaveTextContent('chưa nhập số hoàn thành')
})

// ---------- A2: nộp, đề nghị, có mạng lại không mất dữ liệu ----------
const fullSelf = () => ({ ...stage(0), tasks: [] })
it('A2: hộp xác nhận mở quá thời gian tự lưu rồi nộp: dùng revision mới nhất, không 409', async () => {
  ev = { ...ev, stages: { SELF: fullSelf() } }
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await user.click(screen.getByRole('button', { name: 'Nộp phiếu' }))
  const dlg = await screen.findByRole('dialog')
  await sleep(500)
  expect(puts.length).toBeGreaterThanOrEqual(1)
  await user.click(within(dlg).getByRole('button', { name: 'Nộp phiếu' }))
  await waitFor(() => expect(ev.status).toBe('SUBMITTED'))
  expect(
    screen
      .queryAllByRole('alert')
      .map((a) => a.textContent)
      .join()
  ).not.toMatch(/cập nhật|Chưa lưu/)
})
it('A2: nộp khi một lượt tự lưu đang bay: chờ xong, lưu phần còn lại rồi nộp, không gửi chồng', async () => {
  ev = { ...ev, stages: { SELF: fullSelf() } }
  lag = 400
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await waitFor(() => expect(puts).toHaveLength(1)) // lượt đầu đang bay
  await user.click(screen.getByRole('button', { name: 'Nộp phiếu' }))
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Nộp phiếu' })
  )
  await waitFor(() => expect(ev.status).toBe('SUBMITTED'), { timeout: 4000 })
  expect(puts.map((p) => p.baseRevision)).toEqual([3])
  expect(submits).toHaveLength(1)
  expect(
    screen
      .queryAllByRole('alert')
      .map((a) => a.textContent)
      .join()
  ).not.toMatch(/cập nhật|Chưa lưu/)
})
it('A2: đề nghị thêm việc khi đang nhập dở: phần đang nhập còn nguyên', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/positions', () => HttpResponse.json([])),
    http.post('*/api/v1/staff-eval/evaluations/:id/proposals', () => {
      ev = {
        ...ev,
        revision: ev.revision + 1,
        tasks: [...ev.tasks, task({ id: 'k2', status: 'PROPOSED', name: 'Trực' })]
      }
      return HttpResponse.json(ev)
    })
  )
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await user.type(screen.getByLabelText('Ưu điểm'), 'Rất tốt')
  await user.click(screen.getByRole('button', { name: 'Đề nghị thêm việc' }))
  await user.click(await screen.findByText('Tự ghi'))
  await user.type(await screen.findByLabelText('Tên việc'), 'Trực')
  await user.type(screen.getByLabelText('Đơn vị tính'), 'buổi')
  await user.click(screen.getByRole('button', { name: 'Gửi đề nghị' }))
  await screen.findByText('Chờ tổ trưởng nhận')
  expect((screen.getByLabelText(L) as HTMLInputElement).value).toBe('90')
  expect((screen.getByLabelText('Ưu điểm') as HTMLTextAreaElement).value).toBe('Rất tốt')
})
it('A2: có mạng lại và bản mới có revision cao hơn: phần đang nhập không bị mất', async () => {
  const { user, queryClient } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  ev = { ...ev, revision: 9 }
  act(() => onlineManager.setOnline(false))
  act(() => onlineManager.setOnline(true))
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))
  await sleep(100)
  expect((screen.getByLabelText(L) as HTMLInputElement).value).toBe('90')
  await waitFor(() => expect(puts.at(-1)?.baseRevision).toBe(9))
})

// ---------- A3: nháp trong máy khi mở lại phiếu ----------
it('A3: rời trang (đã lưu hết), máy khác sửa, quay lại: thấy bản của máy chủ, không ghi đè', async () => {
  const a = renderWithProviders(<MyEvaluationPage />, { me })
  await a.user.type(await screen.findByLabelText(L), '80')
  await waitFor(() => expect(puts).toHaveLength(1))
  a.unmount()
  expect(readDraft(draftKey(me.user.id, 'e1', 'self'))).toBeNull()
  ev = { ...ev, revision: ev.revision + 1, stages: { SELF: stage(95) } }
  puts = []
  renderWithProviders(<MyEvaluationPage />, { me })
  await waitFor(() => expect((screen.getByLabelText(L) as HTMLInputElement).value).toBe('95'))
  await sleep(600)
  expect(puts).toHaveLength(0)
})
it('A3: nháp từ revision cũ không tự áp: hỏi, "Khôi phục" ghép 3 chiều, "Dùng bản mới nhất" xóa nháp', async () => {
  const lead = meWith('TEACHER', { reviewStaff: true })
  const actions = { ...evaluation().actions, editSelf: false, propose: false, review: true }
  const mk = (rev: number, done: number) =>
    evaluation({ status: 'SUBMITTED', revision: rev, stages: { SELF: stage(done) }, actions })
  server.use(http.get('*/api/v1/staff-eval/evaluations/:id', () => HttpResponse.json(ev)))
  ev = mk(5, 90)
  const a = renderWithProviders(<EvaluationPage />, { me: lead, route: '/danh-gia/phieu/:id' })
  const i = await screen.findByLabelText(L)
  await a.user.clear(i)
  await a.user.type(i, '70')
  await a.user.type(screen.getByLabelText(/Lý do điều chỉnh/), 'Đếm sai')
  a.unmount()
  const key = draftKey(lead.user.id, 'e1', 'team')
  expect(readDraft(key)).not.toBeNull()
  ev = mk(9, 75)
  const b = renderWithProviders(<EvaluationPage />, { me: lead, route: '/danh-gia/phieu/:id' })
  expect(await screen.findByText(/Có phần chưa lưu từ/)).toBeInTheDocument()
  expect((screen.getByLabelText(L) as HTMLInputElement).value).toBe('75') // chưa tự áp
  await b.user.click(screen.getByRole('button', { name: 'Khôi phục phần chưa lưu' }))
  expect((screen.getByLabelText(L) as HTMLInputElement).value).toBe('70')
  expect((screen.getByLabelText(/Lý do điều chỉnh/) as HTMLTextAreaElement).value).toBe('Đếm sai')
  b.unmount()
  ev = mk(12, 75) // phiếu lại đổi: nháp (revision 9) không còn cùng revision
  const c = renderWithProviders(<EvaluationPage />, { me: lead, route: '/danh-gia/phieu/:id' })
  await screen.findByText(/Có phần chưa lưu từ/)
  await c.user.click(screen.getByRole('button', { name: 'Dùng bản mới nhất' }))
  expect(readDraft(key)).toBeNull()
  expect((screen.getByLabelText(L) as HTMLInputElement).value).toBe('75')
})

// ---------- A4: "Bỏ thay đổi" là bỏ thật ----------
it('A4: rời trang khi có ô sai: hỏi; "Rời trang" không gửi gì và xóa nháp trong máy', async () => {
  const { user, router } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), 'abc')
  await act(async () => void router.navigate('/khong-co'))
  const d = await screen.findByRole('dialog')
  await user.click(within(d).getByRole('button', { name: 'Rời trang' }))
  await sleep(800)
  expect(puts).toHaveLength(0)
  expect(readDraft(draftKey(me.user.id, 'e1', 'self'))).toBeNull()
})
it('A4: Hiệu trưởng chuyển bước và "Bỏ thay đổi": nháp bị xóa, quay lại thấy bản máy chủ', async () => {
  const actions = { ...evaluation().actions, editSelf: false, review: true, approve: true }
  server.use(
    http.get('*/api/v1/staff-eval/evaluations/:id', () =>
      HttpResponse.json(evaluation({ status: 'SUBMITTED', stages: { SELF: stage(90) }, actions }))
    )
  )
  const pr = meWith('PRINCIPAL', { reviewStaff: true, approveStaffEval: true })
  const { user } = renderWithProviders(<EvaluationPage />, { me: pr, route: '/danh-gia/phieu/:id' })
  await user.type(await screen.findByLabelText('Nhận xét của tổ'), 'ABC')
  await user.click(screen.getByText('Hiệu trưởng duyệt'))
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Bỏ thay đổi' })
  )
  await screen.findByLabelText('Nhận xét của Hiệu trưởng')
  expect(readDraft(draftKey(pr.user.id, 'e1', 'team'))).toBeNull()
  await user.click(screen.getByText('Đánh giá cấp tổ'))
  expect(((await screen.findByLabelText('Nhận xét của tổ')) as HTMLTextAreaElement).value).toBe('')
})

// ---------- A5, B6: giao việc ----------
const lockedBody = (members: { userId: string; fullName: string }[]) =>
  HttpResponse.json(
    {
      error: {
        code: 'evaluation_locked',
        message: 'Phiếu đã nộp, không giao việc được nữa',
        details: { members }
      }
    },
    { status: 409 }
  )
async function assignSetup(members: { userId: string; fullName: string }[]) {
  const data: Parameters<typeof assignments>[0] = [
    { fullName: 'Hoa', evaluationId: 'e1', revision: 3, tasks: [task()] },
    { fullName: 'Lan', evaluationId: 'e2', revision: 1, tasks: [task({ id: 'k9' })] }
  ]
  server.use(
    http.get('*/api/v1/staff-eval/rows', () =>
      HttpResponse.json({
        month: '2026-12',
        departments: [],
        rows: [],
        teamDeadline: '2027-01-05T17:00:00Z'
      })
    ),
    http.get('*/api/v1/staff-eval/assignments', () => HttpResponse.json(assignments(data))),
    http.put('*/api/v1/staff-eval/assignments', () => lockedBody(members))
  )
  const r = renderWithProviders(<AssignPage />, { me: meWith('TEACHER', { reviewStaff: true }) })
  const edit = async (v: string) => {
    const q = await screen.findByLabelText('Số lượng: Dạy học trên lớp')
    await r.user.clear(q)
    await r.user.type(q, v)
  }
  await edit('50')
  await r.user.click(screen.getByText('Lan'))
  await edit('60')
  await r.user.click(screen.getByRole('button', { name: /Lưu việc của 2 người/ }))
  return { ...r, data, edit }
}
it('A5: evaluation_locked kèm danh sách người: nêu tên, người khác giữ phần sửa, lưu được', async () => {
  const { user } = await assignSetup([{ userId: 'u1', fullName: 'Hoa' }])
  const al = await screen.findByRole('alert')
  expect(al).toHaveTextContent('Hoa')
  expect(within(al).getByRole('button', { name: 'Xem bản mới của Hoa' })).toBeInTheDocument()
  expect((screen.getByLabelText('Số lượng: Dạy học trên lớp') as HTMLInputElement).value).toBe('60')
  expect(screen.getByRole('button', { name: /Lưu việc của 1 người/ })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: /^Hoa/ }))
  expect((screen.getByLabelText('Số lượng: Dạy học trên lớp') as HTMLInputElement).value).toBe('50') // vẫn giữ
})
it('A5: không biết ai (members rỗng): "Tải lại" không xóa phần sửa của ai', async () => {
  const { user } = await assignSetup([])
  const al = await screen.findByRole('alert')
  await user.click(within(al).getByRole('button', { name: 'Tải lại' }))
  await sleep(500)
  expect((screen.getByLabelText('Số lượng: Dạy học trên lớp') as HTMLInputElement).value).toBe('60')
  expect(screen.getByRole('button', { name: /Lưu việc của 2 người/ })).toBeInTheDocument()
})
it('B6: Hoàn tác thay đổi xóa danh sách xung đột', async () => {
  const { user } = await assignSetup([{ userId: 'u1', fullName: 'Hoa' }])
  await screen.findByRole('alert')
  await user.click(screen.getByRole('button', { name: 'Hoàn tác thay đổi' }))
  expect(screen.queryByRole('button', { name: 'Xem bản mới của Hoa' })).toBeNull()
})

// ---------- A6: chỉ đọc theo chặng có hiệu lực ----------
it('A6: chỉ đọc: đ) và e) lấy theo chặng có hiệu lực (Hiệu trưởng), không phải tự chấm', async () => {
  ev = evaluation({
    formula: 'MANAGER',
    status: 'APPROVED',
    stages: {
      SELF: stage(90, { orgPct: 100, unityPct: 100 }),
      FINAL: stage(90, { orgPct: 50, unityPct: 50, totals: { ...T, d: 80 } })
    },
    actions: { ...evaluation().actions, editSelf: false, propose: false }
  })
  renderWithProviders(<MyEvaluationPage />, { me })
  const g = await screen.findByRole('radiogroup', { name: /tổ chức triển khai/ })
  const checked = within(g)
    .getAllByRole('radio')
    .find((r) => (r as HTMLInputElement).checked)
  expect((checked as HTMLInputElement).value).toBe('50')
  // Chỉ đọc: mức 75/50/25 không có ô nhập mờ
  expect(screen.queryByLabelText(/Số việc chất lượng 75%/)).toBeNull()
})

// ---------- Chỉ đọc: chữ thường, chỉ các mức khác 0 ----------
for (const [name, width] of [
  ['bảng', 1440],
  ['thẻ điện thoại', 375]
] as const) {
  it(`chỉ đọc (${name}): "Đạt 100%: 8 · 75%: 1", không có ô nhập mờ`, async () => {
    setViewport(width)
    const r = { ...result(9), q100: 8, q75: 1 }
    ev = evaluation({
      status: 'SUBMITTED',
      stages: { SELF: stage(9, { tasks: [r] }) },
      actions: { ...evaluation().actions, editSelf: false, propose: false }
    })
    renderWithProviders(<MyEvaluationPage />, { me })
    await screen.findAllByText(/Đạt 100%/)
    expect(screen.getAllByText(/Đạt 100%/)[0]).toHaveTextContent('Đạt 100%: 8 · 75%: 1')
    expect(screen.getAllByText(/Đạt 100%/)[1]).toHaveTextContent('Đạt 100%: 9')
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  })
}
