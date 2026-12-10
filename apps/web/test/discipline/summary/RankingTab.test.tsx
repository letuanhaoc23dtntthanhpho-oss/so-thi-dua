import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import type { ClassReportRowDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { RankingTab } from '../../../src/pages/discipline/summary/RankingTab'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const rows: ClassReportRowDto[] = Array.from({ length: 8 }, (_, i) => ({
  rank: i + 1,
  classId: `c${i}`,
  className: `10A${i + 1}`,
  homeroomTeacherName: 'Cô Lan',
  classScore: 10,
  areaScore: 5,
  dormScore: 4,
  total: 19 - i
}))

function mock(calls: string[] = []) {
  server.use(
    http.get('*/api/v1/reports/weeks', () =>
      HttpResponse.json({
        weeks: [
          { weekStart: '2026-12-07', weekEnd: '2026-12-13', isCurrent: true },
          { weekStart: '2026-11-30', weekEnd: '2026-12-06', isCurrent: false }
        ],
        defaultWeek: '2026-11-30',
        keptFrom: '2026-06-01'
      })
    ),
    http.get('*/api/v1/reports/weekly', ({ request }) => {
      calls.push(new URL(request.url).searchParams.get('weekStart') ?? '')
      return HttpResponse.json({
        weekStart: '2026-11-30',
        weekEnd: '2026-12-06',
        openAppeals: 2,
        rows
      })
    })
  )
}

it('hiện 8 lớp, thông báo đề nghị đang chờ, link Xuất Excel có weekStart', async () => {
  setViewport(1440)
  const calls: string[] = []
  mock(calls)
  renderWithProviders(<RankingTab />, { me: makeMe(), route: '/ne-nep/tong-ket/xep-hang' })
  expect(await screen.findByText('10A8')).toBeInTheDocument()
  expect(screen.getAllByText(/^10A\d$/)).toHaveLength(8)
  expect(screen.getByText(/Còn 2 đề nghị xem lại đang chờ/)).toBeInTheDocument()
  await waitFor(() => expect(calls).toContain('2026-11-30'))
  expect(screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')).toBe(
    '/api/v1/reports/weekly/export?weekStart=2026-11-30'
  )
})

it('đổi tuần chỉ áp dụng khi bấm Tìm kiếm', async () => {
  setViewport(1440)
  const calls: string[] = []
  mock(calls)
  const { user } = renderWithProviders(<RankingTab />, {
    me: makeMe(),
    route: '/ne-nep/tong-ket/xep-hang'
  })
  await screen.findByText('10A8')
  await user.click(screen.getByLabelText('Tuần'))
  await user.click(await screen.findByText(/\(tuần này\)/))
  expect(calls.at(-1)).toBe('2026-11-30')
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(calls.at(-1)).toBe('2026-12-07'))
})

it('điện thoại 375: hiện thẻ', async () => {
  setViewport(375)
  mock()
  renderWithProviders(<RankingTab />, { me: makeMe(), route: '/ne-nep/tong-ket/xep-hang' })
  expect(await screen.findByText('1. 10A1')).toBeInTheDocument()
  expect(screen.queryByRole('table')).toBeNull()
})
