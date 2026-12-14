import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { beforeEach, expect, it } from 'vitest'
import type {
  StaffEvalStageDto,
  StaffEvalTotals,
  StaffEvalYearDto,
  StaffEvaluationDto,
  SummaryMonth
} from '@sotd/shared'
import { PrintMonthPage } from '../../src/pages/staff-eval/print/PrintMonthPage'
import { PrintYearPage } from '../../src/pages/staff-eval/print/PrintYearPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { evaluation, meWith } from './fixtures'

const totals = (over: Partial<StaffEvalTotals> = {}): StaffEvalTotals => ({
  common: 28,
  work: 62,
  total: 90,
  a: 100,
  b: 95,
  c: 90,
  d: null,
  rank: 'EXCELLENT',
  ...over
})
const stage = (over: Partial<StaffEvalStageDto> = {}): StaffEvalStageDto => ({
  criteria: [{ key: 'I.1', level: 2, score: 4 }],
  tasks: [],
  orgPct: null,
  unityPct: null,
  comment: '',
  changeReason: null,
  totals: totals(),
  savedByName: 'Nguyễn Thị Hoa',
  savedAt: '2026-12-30T01:00:00Z',
  ...over
})

const serve = (...evs: StaffEvaluationDto[]) =>
  server.use(
    http.get('*/api/v1/staff-eval/evaluations/:id', ({ params }) => {
      const ev = evs.find((e) => e.id === params.id)
      return ev
        ? HttpResponse.json(ev)
        : HttpResponse.json(
            { error: { code: 'not_found', message: 'Không tìm thấy phiếu' } },
            { status: 404 }
          )
    })
  )

async function open(path: string, names?: Record<string, string>) {
  const r = renderWithProviders(<PrintMonthPage />, { me: meWith('TEACHER', {}) })
  await r.router.navigate(path, names ? { state: { names } } : undefined)
  return r
}
const cells = (level: string) =>
  Array.from(document.querySelector(`[data-level="${level}"]`)!.querySelectorAll('td')).map(
    (td) => td.textContent
  )

beforeEach(() => setViewport(1440))

it('Mẫu 01: điểm tự chấm nằm đúng dòng mức được chọn, cộng ở dòng tiêu chí, nhóm và tổng', async () => {
  serve(evaluation({ stages: { SELF: stage() } }))
  await open('/__test__?ids=e1')
  await screen.findByText('PHIẾU THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC')
  expect(cells('I.1:2')[3]).toBe('4')
  expect(cells('I.1:1')[3]).toBe('')
  expect(cells('I.1:3')[3]).toBe('')
  // mức in đủ điểm gốc
  expect(cells('I.1:5')[2]).toBe('0')
  expect(cells('I.2:5')[2]).toBe('0–1')
  expect(cells('II.1:5')[2]).toBe('0–0,5')
  expect(cells('II.1:2')[2]).toBe('2,0')
  expect(screen.getByText('(Kỳ theo dõi, đánh giá: Tháng 12 năm 2026)')).toBeInTheDocument()
  const rows = Array.from(document.querySelectorAll('.pp-table tbody tr'))
  const group = rows.find((r) => r.querySelector('td')?.textContent === 'I')!
  expect(group.querySelectorAll('td')[3]!.textContent).toBe('4')
  const total = rows.find((r) => r.textContent?.startsWith('Tổng cộng'))!
  expect(total.querySelectorAll('td')[3]!.textContent).toBe('28')
})

it('phiếu giáo viên: d, đ, e để "…"; phiếu quản lý: điền d, đ, e và dòng giữ chức vụ', async () => {
  serve(
    evaluation({ id: 'e1', stages: { SELF: stage() } }),
    evaluation({
      id: 'e2',
      formula: 'MANAGER',
      fullName: 'Phạm Quản Lý',
      stages: { SELF: stage({ orgPct: 100, unityPct: 50, totals: totals({ d: 88.5 }) }) }
    })
  )
  await open('/__test__?ids=e1,e2')
  await screen.findAllByText('PHIẾU THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC')
  await waitFor(() => expect(document.querySelectorAll('section.pp-sheet')).toHaveLength(2))
  const [teacher, manager] = Array.from(document.querySelectorAll('section.pp-sheet'))
  const line = (root: Element, re: RegExp) =>
    Array.from(root.querySelectorAll('.pp-line')).find((p) => re.test(p.textContent ?? ''))!
      .textContent
  for (const re of [/^- d là/, /^- đ là/, /^- e là/]) expect(line(teacher!, re)).toMatch(/…%$/)
  expect(line(teacher!, /không giữ chức vụ/)).toMatch(/62 điểm$/)
  expect(line(teacher!, /đối với VC giữ chức vụ/)).toMatch(/… điểm$/)
  expect(line(manager!, /^- d là/)).toMatch(/88,5%$/)
  expect(line(manager!, /^- đ là/)).toMatch(/100%$/)
  expect(line(manager!, /^- e là/)).toMatch(/50%$/)
  expect(line(manager!, /đối với VC giữ chức vụ/)).toMatch(/62 điểm$/)
  expect(line(manager!, /không giữ chức vụ/)).toMatch(/… điểm$/)
})

it('bản nháp có nhãn; đã duyệt lấy số Hiệu trưởng kèm điểm tự chấm, tên Hiệu trưởng ở chữ ký', async () => {
  serve(
    evaluation({ id: 'e1', status: 'SUBMITTED', stages: { SELF: stage() } }),
    evaluation({
      id: 'e2',
      status: 'APPROVED',
      strengths: 'Hoàn thành tốt',
      stages: {
        SELF: stage({ totals: totals({ common: 28 }) }),
        TEAM: stage({ comment: 'Ý kiến tổ' }),
        FINAL: stage({
          comment: '',
          savedByName: 'Hoàng Trọng Hưng',
          totals: totals({ common: 27, total: 89 })
        })
      }
    })
  )
  await open('/__test__?ids=e1,e2')
  await waitFor(() => expect(document.querySelectorAll('section.pp-sheet')).toHaveLength(2))
  const [draft, done] = Array.from(document.querySelectorAll('section.pp-sheet'))
  expect(within(draft as HTMLElement).getByText('BẢN NHÁP – CHƯA DUYỆT')).toBeInTheDocument()
  expect(within(done as HTMLElement).queryByText('BẢN NHÁP – CHƯA DUYỆT')).toBeNull()
  expect(within(done as HTMLElement).getByText(/27\/30 điểm \(tự chấm: 28\)/)).toBeInTheDocument()
  expect(within(done as HTMLElement).getByText('Hoàng Trọng Hưng')).toBeInTheDocument()
  // nhận xét: FINAL trống thì lấy TEAM
  expect(within(done as HTMLElement).getByText('Ý kiến tổ')).toBeInTheDocument()
  expect(within(draft as HTMLElement).queryByText('Hoàng Trọng Hưng')).toBeNull()
})

it('phiếu của chính Hiệu trưởng: ô cấp trên không ghi tên', async () => {
  serve(
    evaluation({
      // Cấp trên xếp loại Hiệu trưởng nên phiếu dừng ở SUBMITTED, không có chặng FINAL.
      status: 'SUBMITTED',
      fullName: 'Hoàng Trọng Hưng',
      positionName: 'Hiệu trưởng',
      stages: { SELF: stage() }
    })
  )
  await open('/__test__?ids=e1')
  await screen.findByText('HIỆU TRƯỞNG')
  const signs = Array.from(document.querySelectorAll('.pp-sign strong')).map((e) => e.textContent)
  expect(signs).toEqual(['CÁ NHÂN TỰ ĐÁNH GIÁ', 'Hoàng Trọng Hưng', 'HIỆU TRƯỞNG', ''])
})

it('nhiều phiếu, một phiếu lỗi: báo tên, các phiếu còn lại vẫn in được', async () => {
  serve(evaluation({ id: 'e1' }), evaluation({ id: 'e3', fullName: 'Trần Văn Ba' }))
  await open('/__test__?ids=e1,e2,e3', { e2: 'Lê Thị Cúc' })
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Lê Thị Cúc'))
  await waitFor(() => expect(document.querySelectorAll('section.pp-sheet')).toHaveLength(2))
  expect(screen.getByRole('button', { name: 'In' })).toBeEnabled()
})

it('nút In chỉ bật khi tải xong', async () => {
  let release: () => void = () => undefined
  const gate = new Promise<void>((r) => (release = r))
  server.use(
    http.get('*/api/v1/staff-eval/evaluations/:id', async () => {
      await gate
      return HttpResponse.json(evaluation())
    })
  )
  await open('/__test__?ids=e1')
  const btn = await screen.findByRole('button', { name: 'In' })
  expect(btn).toBeDisabled()
  release()
  await waitFor(() => expect(btn).toBeEnabled())
})

it('bảng kê công việc: tắt mặc định, bật thì có bảng với 4 mức chất lượng và 4 mức tiến độ', async () => {
  const done = {
    taskId: 'k1',
    done: 90,
    q100: 80,
    q75: 10,
    q50: 0,
    q25: 0,
    p100: 90,
    p75: 0,
    p50: 0,
    p25: 0,
    evidenceUrl: null
  }
  serve(evaluation({ stages: { SELF: stage({ tasks: [done as never] }) } }))
  const { user } = await open('/__test__?ids=e1')
  await screen.findByText('PHIẾU THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC')
  expect(screen.queryByText(/BẢNG KÊ CÔNG VIỆC/)).toBeNull()
  await user.click(screen.getByRole('checkbox', { name: 'Kèm bảng kê công việc' }))
  expect(await screen.findByText(/BẢNG KÊ CÔNG VIỆC/)).toBeInTheDocument()
  expect(screen.getByText('Dạy học trên lớp')).toBeInTheDocument()
  expect(screen.getAllByRole('columnheader', { name: '100' })).toHaveLength(2)
})

// ---------- Mẫu 02 ----------

const month = (m: number, state: SummaryMonth['state'], total: number | null): SummaryMonth => ({
  month: `2026-${String(m).padStart(2, '0')}`,
  state,
  total,
  rank: null
})
const yearDto = (over: Partial<StaffEvalYearDto> = {}): StaffEvalYearDto => ({
  year: '2026',
  userId: 'u1',
  fullName: 'Nguyễn Thị Hoa',
  departmentName: 'Tự nhiên 1',
  positionName: 'Giáo viên',
  isPrincipal: false,
  principalName: 'Hoàng Trọng Hưng',
  months: [
    month(1, 'APPROVED', 80),
    month(2, 'EXCLUDED', null),
    month(3, 'APPROVED', 90),
    month(4, 'NONE', null),
    month(5, 'NONE', null),
    month(6, 'NONE', null),
    month(7, 'NONE', null),
    month(8, 'NONE', null),
    month(9, 'NONE', null),
    month(10, 'APPROVED', 70),
    month(11, 'PENDING', null),
    month(12, 'APPROVED', 82)
  ],
  quarters: [
    { period: '2026-Q1', average: 85, monthCount: 2, decision: null },
    { period: '2026-Q2', average: null, monthCount: 0, decision: null },
    { period: '2026-Q3', average: null, monthCount: 0, decision: null },
    { period: '2026-Q4', average: 76, monthCount: 2, decision: null }
  ],
  average: 80.5,
  monthCount: 4,
  selfRank: 'GOOD',
  canSelfRank: false,
  schoolRank: null,
  decision: {
    rank: 'EXCELLENT',
    reason: null,
    average: 80.5,
    decidedByName: 'Hoàng Trọng Hưng',
    decidedAt: '2027-01-10T01:00:00Z',
    outdated: false
  },
  ...over
})

async function openYear(path: string) {
  const r = renderWithProviders(<PrintYearPage />, { me: meWith('TEACHER', {}) })
  await r.router.navigate(path)
  return r
}

it('Mẫu 02: ghi đúng số tháng của từng quý, ô đánh dấu theo tự xếp loại và kết quả', async () => {
  server.use(http.get('*/api/v1/staff-eval/summaries/mine', () => HttpResponse.json(yearDto())))
  await openYear('/__test__?nam=2026')
  await screen.findByText('PHIẾU XẾP LOẠI CHẤT LƯỢNG CÁN BỘ, VIÊN CHỨC')
  expect(screen.getByText('Năm 2026')).toBeInTheDocument()
  expect(screen.getAllByText('Bằng điểm trung bình cộng của 02 tháng')).toHaveLength(2)
  expect(screen.getByText('Bằng điểm trung bình cộng của 04 tháng')).toBeInTheDocument()
  expect(screen.getAllByText('Chưa có tháng nào có điểm')).toHaveLength(2)
  expect(screen.getByText('Không đánh giá')).toBeInTheDocument()
  expect(screen.getByText('Chưa duyệt')).toBeInTheDocument()
  expect(screen.getByText('Tổng điểm trung bình cả năm')).toBeInTheDocument()
  // II: tự xếp loại = Hoàn thành tốt; III: kết quả = xuất sắc
  const marks = Array.from(document.querySelectorAll('.pp-rank')).map((p) => p.textContent)
  expect(marks).toEqual([
    '☐ Hoàn thành xuất sắc nhiệm vụ',
    '☑ Hoàn thành tốt nhiệm vụ',
    '☐ Hoàn thành nhiệm vụ',
    '☐ Không hoàn thành nhiệm vụ',
    '☑ Hoàn thành xuất sắc nhiệm vụ',
    '☐ Hoàn thành tốt nhiệm vụ',
    '☐ Hoàn thành nhiệm vụ',
    '☐ Không hoàn thành nhiệm vụ'
  ])
  expect(screen.getByText('IV. ĐỀ XUẤT PHƯƠNG ÁN XỬ LÝ')).toBeInTheDocument()
  expect(screen.queryByText(/BẢN NHÁP/)).toBeNull()
})

it('Mẫu 02: chưa chốt có nhãn nháp, không ô nào ở mục III được đánh dấu; nhiều người, một lỗi', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/summaries/person/:id', ({ params }) =>
      params.id === 'u2'
        ? HttpResponse.json(
            { error: { code: 'forbidden', message: 'Không có quyền' } },
            { status: 403 }
          )
        : HttpResponse.json(yearDto({ userId: 'u1', decision: null, selfRank: null }))
    )
  )
  await openYear('/__test__?nam=2026&nguoi=u1,u2')
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Người mã u2'))
  expect(await screen.findByText('BẢN NHÁP – CHƯA CHỐT XẾP LOẠI')).toBeInTheDocument()
  expect(document.body.textContent).not.toContain('☑')
})

it('phiếu Hiệu trưởng đã nộp không có nhãn nháp; phiếu chưa nộp vẫn có', async () => {
  serve(
    evaluation({ id: 'e1', isPrincipal: true, status: 'SUBMITTED', stages: { SELF: stage() } }),
    evaluation({ id: 'e2', isPrincipal: true, status: 'DRAFT' })
  )
  await open('/__test__?ids=e1,e2')
  await waitFor(() => expect(document.querySelectorAll('section.pp-sheet')).toHaveLength(2))
  const [sent, draft] = Array.from(document.querySelectorAll<HTMLElement>('section.pp-sheet'))
  expect(within(sent!).queryByText(/BẢN NHÁP/)).toBeNull()
  expect(within(draft!).getByText('BẢN NHÁP – CHƯA DUYỆT')).toBeInTheDocument()
})

it('phiếu tháng không dùng bản cũ trong bộ nhớ đệm khi tải lại lỗi', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/evaluations/:id', () =>
      HttpResponse.json(
        { error: { code: 'forbidden', message: 'Không có quyền' } },
        { status: 403 }
      )
    )
  )
  const r = renderWithProviders(<PrintMonthPage />, { me: meWith('TEACHER', {}) })
  r.queryClient.setQueryData(['staff-eval', 'evaluation', 'e1'], evaluation({ id: 'e1' }))
  await r.router.navigate('/__test__?ids=e1', { state: { names: { e1: 'Lê Thị Cúc' } } })
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Lê Thị Cúc'))
  expect(document.querySelectorAll('section.pp-sheet')).toHaveLength(0)
  expect(screen.getByRole('button', { name: 'In' })).toBeDisabled()
})

it('mất mạng: không in bản cũ, báo rõ lý do', async () => {
  onlineManager.setOnline(false)
  try {
    const r = renderWithProviders(<PrintMonthPage />, { me: meWith('TEACHER', {}) })
    r.queryClient.setQueryData(['staff-eval', 'evaluation', 'e1'], evaluation({ id: 'e1' }))
    await r.router.navigate('/__test__?ids=e1')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Đang mất mạng'))
    expect(document.querySelectorAll('section.pp-sheet')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'In' })).toBeDisabled()
  } finally {
    onlineManager.setOnline(true)
  }
})

it('Mẫu 02: phiếu Hiệu trưởng không có nhãn nháp dù chưa chốt', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/summaries/mine', () =>
      HttpResponse.json(yearDto({ isPrincipal: true, decision: null, selfRank: 'GOOD' }))
    )
  )
  await openYear('/__test__?nam=2026')
  await screen.findByText('PHIẾU XẾP LOẠI CHẤT LƯỢNG CÁN BỘ, VIÊN CHỨC')
  expect(screen.queryByText(/BẢN NHÁP/)).toBeNull()
})

it('Mẫu 02: thanh công cụ cảnh báo tên người có kết quả năm hoặc quý đã đổi điểm', async () => {
  const stale = (over = {}) => ({ ...yearDto().decision!, outdated: true, ...over })
  server.use(
    http.get('*/api/v1/staff-eval/summaries/person/:id', ({ params }) =>
      HttpResponse.json(
        params.id === 'u1'
          ? yearDto({
              userId: 'u1',
              fullName: 'Nguyễn Thị Hoa',
              decision: stale(),
              quarters: yearDto().quarters.map((q) =>
                q.period === '2026-Q4' ? { ...q, decision: stale() } : q
              )
            })
          : yearDto({ userId: 'u2', fullName: 'Trần Văn Ba' })
      )
    )
  )
  await openYear('/__test__?nam=2026&nguoi=u1,u2')
  const alert = await screen.findByText(/Dữ liệu tháng đã đổi sau khi chốt/)
  expect(alert).toHaveTextContent('Nguyễn Thị Hoa (năm 2026, Quý IV năm 2026)')
  expect(alert).not.toHaveTextContent('Trần Văn Ba')
  expect(alert).toHaveClass('pp-noprint')
})
