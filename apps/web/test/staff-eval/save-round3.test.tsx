import { http, HttpResponse, delay } from 'msw'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { COMMON_CRITERIA, type StaffEvaluationDto } from '@sotd/shared'
import { EvaluationPage } from '../../src/pages/staff-eval/EvaluationPage'
import { MyEvaluationPage } from '../../src/pages/staff-eval/MyEvaluationPage'
import { clearAllDrafts } from '../../src/pages/staff-eval/draft-storage'
import { timing } from '../../src/pages/staff-eval/saver'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { evaluation, meWith, mine } from './fixtures'

interface Body {
  baseRevision: number
  criteria: { score: number }[]
  strengths: string
  weaknesses: string
  items: { baseRevision: number }[]
}
const L = 'Hoàn thành: Dạy học trên lớp'
const me = meWith('TEACHER', { selfEvaluate: true })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const T = { common: 30, work: 60, total: 90, a: 90, b: 90, c: 90, d: null, rank: 'GOOD' as const }
const crit = () => COMMON_CRITERIA.map((c) => ({ key: c.key, level: 1, score: c.levels[0]!.min }))
const st = (done: number, o: Record<string, unknown> = {}) => ({
  criteria: crit(),
  tasks: [
    {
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
    }
  ],
  orgPct: null,
  unityPct: null,
  comment: '',
  changeReason: null,
  totals: T,
  savedByName: 'a',
  savedAt: '2026-12-31T00:00:00Z',
  ...o
})
const err = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message } }, { status })

let ev: StaffEvaluationDto
let puts: Body[]
let approves: Body[]
let failWith: { status: number; code: string; message: string } | null
let putDelay = 0

beforeEach(() => {
  timing.autosaveMs = 150
  timing.retryMs = 500
  timing.leaveWaitMs = 300
  sessionStorage.clear()
  setViewport(1440)
  ev = evaluation()
  puts = []
  approves = []
  failWith = null
  putDelay = 0
  server.use(
    http.get('*/api/v1/staff-eval/mine', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month') ?? '2026-12'
      return HttpResponse.json(mine({ ...ev, month }, { month }))
    }),
    http.get('*/api/v1/staff-eval/evaluations/:id', () => HttpResponse.json(ev)),
    http.put('*/api/v1/staff-eval/evaluations/:id/:stage', async ({ request, params }) => {
      const b = (await request.json()) as unknown as Body
      puts.push(b)
      if (putDelay) await delay(putDelay)
      if (failWith) return err(failWith.status, failWith.code, failWith.message)
      if (b.criteria.some((c: { score: number }) => (c.score * 4) % 1))
        return err(400, 'validation_failed', 'Dữ liệu không hợp lệ')
      if (b.baseRevision !== ev.revision)
        return err(409, 'evaluation_conflict', 'Phiếu vừa được cập nhật')
      const k = params.stage === 'self' ? 'SELF' : params.stage === 'review' ? 'TEAM' : 'FINAL'
      ev = {
        ...ev,
        revision: ev.revision + 1,
        stages: { ...ev.stages, [k]: st(0, b as unknown as Record<string, unknown>) } as never,
        ...(k === 'SELF' ? { strengths: b.strengths, weaknesses: b.weaknesses } : {})
      }
      return HttpResponse.json(ev)
    }),
    http.post('*/api/v1/staff-eval/evaluations/:id/reopen', () => {
      const s = { ...ev.stages }
      delete s.FINAL
      ev = {
        ...ev,
        status: 'REVIEWED',
        revision: ev.revision + 1,
        stages: s,
        actions: { ...ev.actions, review: true, approve: true, reopen: false }
      }
      return HttpResponse.json(ev)
    }),
    http.post('*/api/v1/staff-eval/approve', async ({ request }) => {
      const b = (await request.json()) as Body
      approves.push(b)
      return b.items[0]!.baseRevision === ev.revision
        ? new HttpResponse(null, { status: 204 })
        : err(409, 'evaluation_conflict', 'Phiếu vừa được cập nhật, hãy tải lại')
    })
  )
})
afterEach(() => {
  timing.autosaveMs = 4000
  timing.retryMs = 15000
  timing.leaveWaitMs = 5000
})

it('C1: Hiệu trưởng mở lại rồi sửa ngay: gõ ăn, Lưu gửi thật, Duyệt đúng revision', async () => {
  ev = evaluation({
    id: ':id',
    status: 'APPROVED',
    revision: 8,
    stages: { SELF: st(90), TEAM: st(90), FINAL: st(90) } as never,
    actions: { ...evaluation().actions, editSelf: false, propose: false, reopen: true }
  })
  const { user } = renderWithProviders(<EvaluationPage />, {
    me: meWith('PRINCIPAL', { reviewStaff: true, approveStaffEval: true }),
    route: '/danh-gia/phieu/:id'
  })
  await user.click(await screen.findByRole('button', { name: 'Mở lại' }))
  const d = await screen.findByRole('dialog')
  await user.type(within(d).getByRole('textbox'), 'Xem lại')
  await user.click(within(d).getByRole('button', { name: 'Mở lại' }))
  await waitFor(() => expect(ev.status).toBe('REVIEWED'))
  const box = (await waitFor(() => {
    const el = document.getElementById('comment')
    if (!el) throw new Error('chưa có ô nhận xét')
    return el
  })) as HTMLTextAreaElement
  await user.type(box, 'Hạ điểm')
  expect(box.value).toBe('Hạ điểm')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(puts).toHaveLength(1))
  await user.click(screen.getByRole('button', { name: 'Duyệt' }))
  const btns = await screen.findAllByRole('button', { name: 'Duyệt' })
  await user.click(btns[btns.length - 1]!)
  await waitFor(() => expect(approves).toHaveLength(1))
  expect(approves[0]!.items[0]!.baseRevision).toBe(ev.revision)
})

it('C1: Phiếu của tôi chọn "Rời trang" mà đích là chính phiếu đó: tự lưu vẫn chạy sau đó', async () => {
  const { user, router } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), 'abc')
  await act(async () => void router.navigate('/__test__?x=1'))
  const dlg = await screen.findByRole('dialog')
  await user.click(within(dlg).getByRole('button', { name: 'Rời trang' }))
  await user.type(screen.getByLabelText('Ưu điểm'), 'Tốt')
  await waitFor(() => expect(puts).toHaveLength(1))
  expect(puts[0]!.strengths).toBe('Tốt')
})

it('C2: gõ sai ở ô 75% rồi "Bỏ sai sót": hết lỗi, Nộp phiếu mở lại', async () => {
  ev = evaluation({ stages: { SELF: st(90) } as never })
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await screen.findByLabelText(L)
  await user.click(screen.getByRole('button', { name: 'Có sai sót: Dạy học trên lớp' }))
  await user.type(screen.getByLabelText('Số việc chất lượng 75%: Dạy học trên lớp'), '.5')
  expect(screen.getByRole('button', { name: 'Nộp phiếu' })).toBeDisabled()
  expect(screen.getByText(/còn ô chưa hợp lệ: Dạy học trên lớp/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Bỏ sai sót: Dạy học trên lớp' }))
  expect(screen.getByRole('button', { name: 'Nộp phiếu' })).toBeEnabled()
  expect(screen.queryByText(/còn ô chưa hợp lệ/)).toBeNull()
})

it('C2: nháp khôi phục không mang cờ ô sai', async () => {
  ev = evaluation({ stages: { SELF: st(90) } as never })
  const a = renderWithProviders(<MyEvaluationPage />, { me })
  const i = await screen.findByLabelText(L)
  await a.user.type(screen.getByLabelText('Ưu điểm'), 'A')
  await a.user.clear(i)
  await a.user.type(i, '1.5')
  const raw = Object.entries(sessionStorage)
  a.unmount()
  for (const [k, v] of raw) sessionStorage.setItem(k, v as string)
  renderWithProviders(<MyEvaluationPage />, { me })
  const j = (await screen.findByLabelText(L)) as HTMLInputElement
  expect(j.getAttribute('aria-invalid')).toBeNull()
  expect(screen.queryByText(/còn ô chưa hợp lệ/)).toBeNull()
})

it('C3: điểm tiêu chí 0,3: báo tại ô, không gửi, không lặp', async () => {
  ev = evaluation({ stages: { SELF: st(90) } as never })
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await screen.findByLabelText(L)
  await user.click(within(screen.getByTestId('criterion-II.1')).getAllByRole('radio')[4]!)
  const s = screen.getByLabelText('Điểm tiêu chí II.1')
  await user.clear(s)
  await user.type(s, '0,3')
  await user.tab()
  expect(within(screen.getByTestId('criterion-II.1')).getByText(/bội của 0,25/)).toBeInTheDocument()
  await sleep(900)
  expect(
    puts.filter((p) => p.criteria.some((c: { score: number }) => (c.score * 4) % 1))
  ).toHaveLength(0)
  expect(screen.getByText(/còn ô chưa hợp lệ: Tiêu chí II.1/)).toBeInTheDocument()
})

it('C3: máy chủ trả 400: hiện thông báo của máy chủ, không tự gửi lại cho tới khi sửa', async () => {
  failWith = { status: 400, code: 'validation_failed', message: 'Lý do không hợp lệ' }
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await waitFor(() => expect(puts).toHaveLength(1))
  await sleep(1200)
  expect(puts).toHaveLength(1)
  expect(screen.getByRole('status')).toHaveTextContent('Lý do không hợp lệ')
  failWith = null
  await user.type(screen.getByLabelText(L), '1')
  await waitFor(() => expect(puts).toHaveLength(2))
})

it('đăng xuất khi còn phần chưa lưu: rời trang không gửi, không ghi nháp trở lại', async () => {
  const r = renderWithProviders(<MyEvaluationPage />, { me })
  await r.user.type(await screen.findByLabelText('Ưu điểm'), 'Riêng tư')
  clearAllDrafts()
  r.unmount()
  await sleep(700)
  expect(puts).toHaveLength(0)
  expect(Object.values(sessionStorage).join()).not.toContain('Riêng tư')
})

it('5xx: thử lại sau thời gian chờ dài (không phải sau 150ms)', async () => {
  failWith = { status: 502, code: 'x', message: 'Lỗi hệ thống' }
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await waitFor(() => expect(puts).toHaveLength(1))
  await sleep(300)
  expect(puts).toHaveLength(1)
  expect(screen.getByRole('status')).toHaveTextContent('sẽ thử lại')
  failWith = null
  await waitFor(() => expect(puts).toHaveLength(2), { timeout: 2000 })
})

it('phiếu đã nộp từ thiết bị khác: báo rõ, không "sẽ thử lại"', async () => {
  failWith = { status: 409, code: 'invalid_status', message: 'Phiếu không còn ở trạng thái nháp' }
  const { user } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await waitFor(() => expect(puts).toHaveLength(1))
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent('Phiếu đã được nộp từ thiết bị khác')
  )
  expect(screen.getByRole('status')).not.toHaveTextContent('sẽ thử lại')
  await sleep(900)
  expect(puts).toHaveLength(1)
})

it('rời trang khi đang lưu chậm: "Đang lưu…", quá hạn thì cho chọn rời đi', async () => {
  putDelay = 3000
  timing.leaveWaitMs = 1200
  const { user, router } = renderWithProviders(<MyEvaluationPage />, { me })
  await user.type(await screen.findByLabelText(L), '90')
  await act(async () => void router.navigate('/khong-co'))
  expect(await screen.findByText('Đang lưu…')).toBeInTheDocument()
  const dlg = await screen.findByRole('dialog', {}, { timeout: 3000 })
  expect(dlg).toHaveTextContent('Việc lưu đang chậm')
  await user.click(within(dlg).getByRole('button', { name: 'Ở lại' }))
})
