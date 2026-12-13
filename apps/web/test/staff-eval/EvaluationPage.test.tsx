import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { COMMON_CRITERIA } from '@sotd/shared'
import { EvaluationPage } from '../../src/pages/staff-eval/EvaluationPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { evaluation, meWith } from './fixtures'

const me = meWith('TEACHER', { reviewStaff: true })
const self = {
  criteria: COMMON_CRITERIA.map((c) => ({ key: c.key, level: 1, score: c.levels[0]!.min })),
  tasks: [
    {
      taskId: 'k1',
      done: 90,
      q100: 90,
      q75: 0,
      q50: 0,
      q25: 0,
      p100: 90,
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
  totals: {
    common: 30,
    work: 65.63,
    total: 95.63,
    a: 93.75,
    b: 93.75,
    c: 93.75,
    d: null,
    rank: 'EXCELLENT' as const
  },
  savedByName: 'Hoa',
  savedAt: '2026-12-31T00:00:00Z'
}
let puts: Record<string, unknown>[] = []

beforeEach(() => {
  puts = []
  setViewport(1440)
  server.use(
    http.get('*/api/v1/staff-eval/evaluations/:id', () =>
      HttpResponse.json(
        evaluation({
          status: 'SUBMITTED',
          stages: { SELF: self },
          actions: { ...evaluation().actions, editSelf: false, review: true }
        })
      )
    ),
    http.put('*/api/v1/staff-eval/evaluations/:id/review', async ({ request }) => {
      puts.push((await request.json()) as never)
      return HttpResponse.json(
        evaluation({ status: 'SUBMITTED', revision: 4, stages: { SELF: self } })
      )
    })
  )
})

it('tổ chấm khác tự chấm: ô được tô, bắt buộc lý do mới lưu được', async () => {
  const { user } = renderWithProviders(<EvaluationPage />, { me, route: '/danh-gia/phieu/:id' })
  await screen.findByRole('button', { name: 'Hoàn tất đánh giá' })
  expect(screen.getByText('Điểm tự chấm')).toBeInTheDocument()
  const crit = screen.getByTestId('criterion-II.1')
  expect(crit).not.toHaveAttribute('data-different')
  await user.click(within(crit).getAllByRole('radio')[1]!)
  await waitFor(() =>
    expect(screen.getByTestId('criterion-II.1')).toHaveAttribute('data-different', 'true')
  )
  const save = screen.getByRole('button', { name: 'Lưu' })
  expect(save).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent('vui lòng ghi lý do')
  await user.type(screen.getByLabelText(/Lý do điều chỉnh/), 'Họp tổ thống nhất')
  expect(save).toBeEnabled()
  await user.click(save)
  await waitFor(() => expect(puts).toHaveLength(1))
  expect(puts[0]).toMatchObject({ baseRevision: 3, changeReason: 'Họp tổ thống nhất' })
})
