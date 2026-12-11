import { useEffect } from 'react'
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

const mounts = vi.hoisted(() => ({ count: 0 }))
let n = 0

vi.mock('../../../src/components/UndoBar', () => ({
  UndoBar: () => {
    useEffect(() => {
      mounts.count += 1
    }, [])
    return <div>undo-bar</div>
  }
}))

vi.mock('../../../src/pages/discipline/scoring/slots', async () => {
  const actual = await vi.importActual<
    typeof import('../../../src/pages/discipline/scoring/slots')
  >('../../../src/pages/discipline/scoring/slots')
  return {
    ...actual,
    ScoreDrawerSlot: (p: { onSaved: (r: ScoringBatchResultDto) => void }) => (
      <button
        onClick={() =>
          p.onSaved({
            batchId: `b${++n}`,
            evaluations: [{ id: `e${n}` }] as ScoringBatchResultDto['evaluations']
          })
        }
      >
        giả lập lưu
      </button>
    )
  }
})

it('lưu lần hai khởi động lại UndoBar (đếm giờ 10 giây chạy lại)', async () => {
  setViewport(1440)
  server.use(
    http.get('*/api/v1/scoring/categories', () =>
      HttpResponse.json([
        { id: 'c1', name: 'Nội vụ', targetKind: 'CUSTOM', sortOrder: 0, targetCount: 0, criterionCount: 0 }
      ])
    ),
    http.get('*/api/v1/scoring/targets', () => HttpResponse.json([]))
  )
  const { user } = renderWithProviders(<ScoringPage />, {
    me: makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } }),
    route: '/cham-diem'
  })
  const btn = await screen.findByText('giả lập lưu')
  await act(async () => void (await user.click(btn)))
  await act(async () => void (await user.click(btn)))
  expect(mounts.count).toBe(2)
})
