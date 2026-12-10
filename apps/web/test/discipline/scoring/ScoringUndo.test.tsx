import { act, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import type { ScoringBatchResultDto } from '@sotd/shared'
import { ScoringPage } from '../../../src/pages/discipline/scoring/ScoringPage'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const saved: ScoringBatchResultDto = {
  batchId: 'b1',
  evaluations: [{ id: 'e1' }, { id: 'e2' }] as ScoringBatchResultDto['evaluations']
}

vi.mock('../../../src/pages/discipline/scoring/slots', async () => {
  const actual = await vi.importActual<
    typeof import('../../../src/pages/discipline/scoring/slots')
  >('../../../src/pages/discipline/scoring/slots')
  return {
    ...actual,
    ScoreDrawerSlot: (p: { onSaved: (r: ScoringBatchResultDto) => void }) => (
      <button onClick={() => p.onSaved(saved)}>giả lập lưu</button>
    )
  }
})

it('UndoBar sau khi lưu; Hoàn tác gửi evaluationIds và báo kết quả', async () => {
  setViewport(1440)
  let body: unknown
  server.use(
    http.get('*/api/v1/scoring/categories', () =>
      HttpResponse.json([
        {
          id: 'c1',
          name: 'Nội vụ',
          targetKind: 'CUSTOM',
          sortOrder: 0,
          targetCount: 0,
          criterionCount: 0
        }
      ])
    ),
    http.get('*/api/v1/scoring/targets', () => HttpResponse.json([])),
    http.post('*/api/v1/scoring/undo', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ deleted: ['e1'], skipped: ['e2'] })
    })
  )
  const { user } = renderWithProviders(<ScoringPage />, {
    me: makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } }),
    route: '/cham-diem'
  })
  await act(async () => void (await user.click(await screen.findByText('giả lập lưu'))))
  expect(screen.getByText('Đã lưu 2 dòng.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hoàn tác' }))
  expect(await screen.findByText('Đã hoàn tác 1 dòng')).toBeInTheDocument()
  expect(screen.getByText('1 dòng đã quá 5 phút, không hoàn tác được')).toBeInTheDocument()
  expect(body).toEqual({ evaluationIds: ['e1', 'e2'] })
})
