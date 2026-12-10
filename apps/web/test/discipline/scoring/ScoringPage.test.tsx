import { http, HttpResponse } from 'msw'
import { act, screen, waitFor } from '@testing-library/react'
import type { ScoringTargetDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ScoringPage } from '../../../src/pages/discipline/scoring/ScoringPage'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const dorm: ScoringTargetDto[] = [
  { id: 'r1', name: 'P101', className: '10A1', todayCount: 0 },
  { id: 'r2', name: 'Hội trường', className: null, todayCount: 3 }
]
const teacher = makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } })

function mockTargets(tabs: string[] = []) {
  server.use(
    http.get('*/api/v1/scoring/targets', ({ request }) => {
      const tab = new URL(request.url).searchParams.get('tab') ?? ''
      tabs.push(tab)
      return HttpResponse.json(
        tab === 'DORM' ? dorm : [{ id: 'a1', name: 'Sân trường', className: null, todayCount: 1 }]
      )
    })
  )
}

it('hiện danh sách đối tượng với số lượt', async () => {
  setViewport(1440)
  mockTargets()
  renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  expect(await screen.findByText('P101')).toBeInTheDocument()
  expect(screen.getByText('10A1')).toBeInTheDocument()
  expect(screen.getByText('chưa')).toBeInTheDocument()
  expect(screen.getByText('3 lượt')).toBeInTheDocument()
})

it('đổi sang Khu vực gọi ?tab=AREA', async () => {
  setViewport(1440)
  const tabs: string[] = []
  mockTargets(tabs)
  const { user } = renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  await screen.findByText('P101')
  await user.click(screen.getByText('Khu vực'))
  expect(await screen.findByText('Sân trường')).toBeInTheDocument()
  expect(tabs).toContain('AREA')
})

it('tìm theo tên không dấu lọc tại chỗ', async () => {
  setViewport(1440)
  const tabs: string[] = []
  mockTargets(tabs)
  const { user } = renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  await screen.findByText('P101')
  await user.type(screen.getByLabelText('Tìm theo tên'), 'hoi truong')
  await waitFor(() => expect(screen.queryByText('P101')).not.toBeInTheDocument())
  expect(screen.getByText('Hội trường')).toBeInTheDocument()
  expect(tabs).toEqual(['DORM'])
})

it('HS thường bị chuyển khỏi /cham-diem', async () => {
  setViewport(1440)
  mockTargets()
  const { router } = renderWithProviders(<ScoringPage />, { me: makeMe(), route: '/cham-diem' })
  await waitFor(() => expect(router.state.location.pathname).not.toBe('/cham-diem'))
})

it('/cham-diem/lich-su chọn tab Lịch sử', async () => {
  setViewport(1440)
  mockTargets()
  const { router } = renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  await screen.findByText('P101')
  await act(() => router.navigate('/cham-diem/lich-su'))
  expect(await screen.findByRole('tab', { name: 'Lịch sử', selected: true })).toBeInTheDocument()
})

it('màn hẹp vẫn hiện danh sách', async () => {
  setViewport(390)
  mockTargets()
  renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  expect(await screen.findByText('P101')).toBeInTheDocument()
})
