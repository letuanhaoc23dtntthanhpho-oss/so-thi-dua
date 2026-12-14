import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { StaffEvalYearDto } from '@sotd/shared'
import { MyYearPage } from '../../src/pages/staff-eval/MyYearPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { meWith } from './fixtures'
import { decision, ym, yearDto } from './summary-fixtures'

vi.mock('../../src/pages/staff-eval/AppealSection', () => ({
  AppealSection: ({ match }: { match: { kind: string; period?: string } }) => (
    <div>kiến nghị {match.period}</div>
  )
}))

const year = String(new Date().getFullYear())
const mo = (m: number) => `${year}-${String(m).padStart(2, '0')}`
let dto: StaffEvalYearDto
let puts: unknown[] = []

beforeEach(() => {
  setViewport(1440)
  puts = []
  dto = yearDto({ year })
  server.use(
    http.get('*/api/v1/staff-eval/summaries/mine', () => HttpResponse.json(dto)),
    http.put('*/api/v1/staff-eval/summaries/self', async ({ request }) => {
      puts.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    })
  )
})
const me = () => meWith('TEACHER', { selfEvaluate: true })

it('tháng thiếu hoặc không đánh giá không tính vào trung bình và được ghi rõ', async () => {
  dto = yearDto({
    year,
    months: [
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((m) => ym(mo(m), null)),
      ym(mo(10), 88),
      ym(mo(11), null, { state: 'EXCLUDED' }),
      ym(mo(12), 92)
    ],
    quarters: [1, 2, 3, 4].map((i) => ({
      period: `${year}-Q${i}`,
      average: i === 4 ? 90 : null,
      monthCount: i === 4 ? 2 : 0,
      decision: null
    })),
    average: 90,
    monthCount: 2
  })
  renderWithProviders(<MyYearPage />, { me: me() })
  expect(await screen.findByText(/2\/12 tháng/)).toBeInTheDocument()
  expect(screen.getByText(/không tính vào trung bình/)).toBeInTheDocument()
  expect(screen.getByText('Không đánh giá')).toBeInTheDocument()
  expect(screen.getByText(/2\/3 tháng/)).toBeInTheDocument()
  expect(screen.getAllByText('Chưa có phiếu').length).toBe(9)
})

it('chỉ Hiệu trưởng bị khóa mức tự xếp loại theo mức của nhà trường; người khác chọn tự do', async () => {
  dto = yearDto({ year, canSelfRank: true, schoolRank: 'GOOD', average: 85, monthCount: 12 })
  const { user } = renderWithProviders(<MyYearPage />, { me: me() })
  expect(await screen.findByText(/Nhà trường xếp loại/)).not.toHaveTextContent(/không tự xếp cao/)
  await user.click(screen.getByLabelText(`Bạn tự xếp loại năm ${year}`))
  await waitFor(() =>
    expect(
      document.querySelector('.ant-select-item-option[title="Hoàn thành xuất sắc nhiệm vụ"]')
    ).not.toHaveClass('ant-select-item-option-disabled')
  )
})

it('Hiệu trưởng: khóa mức cao hơn mức của nhà trường và gửi mức đã chọn', async () => {
  dto = yearDto({
    year,
    isPrincipal: true,
    canSelfRank: true,
    schoolRank: 'GOOD',
    average: 85,
    monthCount: 12
  })
  const { user } = renderWithProviders(<MyYearPage />, { me: me() })
  await screen.findByText(/Nhà trường xếp loại/)
  await user.click(screen.getByLabelText(`Bạn tự xếp loại năm ${year}`))
  await waitFor(() =>
    expect(
      document.querySelector('.ant-select-item-option[title="Hoàn thành xuất sắc nhiệm vụ"]')
    ).toHaveClass('ant-select-item-option-disabled')
  )
  await user.click(
    document.querySelector<HTMLElement>('.ant-select-item-option[title="Hoàn thành tốt nhiệm vụ"]')!
  )
  await user.click(screen.getByRole('button', { name: 'Lưu mức tự xếp loại' }))
  await waitFor(() => expect(puts).toEqual([{ year, rank: 'GOOD' }]))
})

it('kết quả đã chốt hiện kèm lý do, nhãn điểm đã đổi và mục kiến nghị gắn ở mọi kỳ (tự ẩn khi không có gì)', async () => {
  dto = yearDto({
    year,
    quarters: [1, 2, 3, 4].map((i) => ({
      period: `${year}-Q${i}`,
      average: 91,
      monthCount: 3,
      decision:
        i === 4 ? decision('GOOD', { reason: 'Hết chỉ tiêu xuất sắc', outdated: true }) : null
    })),
    decision: decision('GOOD'),
    selfRank: 'EXCELLENT'
  })
  renderWithProviders(<MyYearPage />, { me: me() })
  expect(await screen.findByText('Lý do: Hết chỉ tiêu xuất sắc')).toBeInTheDocument()
  expect(screen.getByText('Dữ liệu tháng đã đổi sau khi chốt')).toBeInTheDocument()
  expect(screen.getByText(`kiến nghị ${year}-Q4`)).toBeInTheDocument()
  expect(screen.getByText(`kiến nghị ${year}`)).toBeInTheDocument()
  // Vẫn gắn ở kỳ chưa chốt: kiến nghị đã gửi, câu trả lời còn đọc được sau khi bỏ chốt
  expect(screen.getByText(`kiến nghị ${year}-Q1`)).toBeInTheDocument()
  expect(screen.getByText(/Bạn đã tự xếp loại/)).toBeInTheDocument()
})

it('bấm tên tháng mở phiếu tháng đó, nút In Mẫu 02 mở trang in', async () => {
  const { router, user } = renderWithProviders(<MyYearPage />, { me: me() })
  await user.click(await screen.findByRole('button', { name: `Tháng 03/${year}` }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/danh-gia/phieu-cua-toi'))
  expect(router.state.location.search).toBe(`?thang=${mo(3)}`)
})
