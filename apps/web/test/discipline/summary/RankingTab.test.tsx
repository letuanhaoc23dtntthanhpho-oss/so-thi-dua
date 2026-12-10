import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import type { WeeklyRankingDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { RankingTab } from '../../../src/pages/discipline/summary/RankingTab'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const data: WeeklyRankingDto = {
  weekStart: '2026-11-30',
  categories: [
    { id: 'k1', name: 'Nội vụ' },
    { id: 'k2', name: 'Nền nếp' }
  ],
  groups: [
    {
      key: 'THCS',
      label: 'THCS (khối 6–9)',
      rows: [
        { rank: 1, classId: 'c6', className: '6A', deductions: { k1: 0, k2: 0.5 }, total: 0.5 }
      ]
    },
    {
      key: 'THPT',
      label: 'THPT (khối 10–12)',
      rows: [
        { rank: 1, classId: 'c1', className: '10A1', deductions: { k1: 1.25, k2: 0.75 }, total: 2 },
        { rank: 2, classId: 'c2', className: '10A2', deductions: { k1: 4 }, total: 4 }
      ]
    },
    {
      key: 'OTHER',
      label: 'Khác',
      rows: [{ rank: 1, classId: 'cx', className: 'CLB Toán', deductions: {}, total: 0 }]
    }
  ]
}

function mock(calls: string[] = [], body: WeeklyRankingDto = data) {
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
      return HttpResponse.json(body)
    })
  )
}

it('hiện mỗi nhóm một bảng, cột theo nội dung, số trừ và Tổng trừ; link Xuất Excel có weekStart', async () => {
  setViewport(1440)
  const calls: string[] = []
  mock(calls)
  renderWithProviders(<RankingTab />, { me: makeMe(), route: '/ne-nep/tong-ket/xep-hang' })
  expect(await screen.findByText('10A2')).toBeInTheDocument()
  for (const g of ['THCS (khối 6–9)', 'THPT (khối 10–12)', 'Khác']) {
    expect(screen.getByRole('region', { name: g })).toBeInTheDocument()
  }
  expect(screen.getAllByRole('columnheader', { name: 'Nội vụ' })).toHaveLength(3)
  expect(screen.getAllByRole('columnheader', { name: 'Tổng trừ' })).toHaveLength(3)
  expect(screen.getByText('1,25')).toBeInTheDocument()
  expect(screen.getByText('CLB Toán')).toBeInTheDocument()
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
  await screen.findByText('10A2')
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
  expect(await screen.findByText('2. 10A2')).toBeInTheDocument()
  expect(screen.queryByRole('table')).toBeNull()
})
