import { http, HttpResponse } from 'msw'
import { act, screen, waitFor } from '@testing-library/react'
import type { ScoringCategoryDto, ScoringTargetDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ScoringPage } from '../../../src/pages/discipline/scoring/ScoringPage'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const cat = (id: string, name: string): ScoringCategoryDto => ({
  id,
  name,
  targetKind: 'CUSTOM',
  sortOrder: 0,
  targetCount: 1,
  criterionCount: 1
})
const categories = [cat('c1', 'Nội vụ'), cat('c2', 'Lao động')]
const noiVu: ScoringTargetDto[] = [
  { id: 'r1', name: 'P101', className: '10A1', todayCount: 0 },
  { id: 'r2', name: 'Hội trường', className: null, todayCount: 3 }
]
const teacher = makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } })

function mockTargets(ids: string[] = []) {
  server.use(
    http.get('*/api/v1/scoring/categories', () => HttpResponse.json(categories)),
    http.get('*/api/v1/scoring/targets', ({ request }) => {
      const id = new URL(request.url).searchParams.get('categoryId') ?? ''
      ids.push(id)
      return HttpResponse.json(
        id === 'c1' ? noiVu : [{ id: 'a1', name: 'Vườn rau 1', className: null, todayCount: 1 }]
      )
    })
  )
}

it('hiện tab theo nội dung chấm và danh sách đối tượng với số lượt', async () => {
  setViewport(1440)
  mockTargets()
  renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  expect(await screen.findByText('P101')).toBeInTheDocument()
  expect(screen.getByText('Lao động')).toBeInTheDocument()
  expect(screen.getByText('10A1')).toBeInTheDocument()
  expect(screen.getByText('chưa')).toBeInTheDocument()
  expect(screen.getByText('3 lượt')).toBeInTheDocument()
})

it('đổi sang nội dung khác gọi ?categoryId và giữ ?tab trên URL', async () => {
  setViewport(1440)
  const ids: string[] = []
  mockTargets(ids)
  const { user, router } = renderWithProviders(<ScoringPage />, {
    me: teacher,
    route: '/cham-diem'
  })
  await screen.findByText('P101')
  await user.click(screen.getByText('Lao động'))
  expect(await screen.findByText('Vườn rau 1')).toBeInTheDocument()
  expect(ids).toContain('c2')
  expect(router.state.location.search).toBe('?tab=c2')
})

it('?tab=<categoryId> chọn sẵn nội dung', async () => {
  setViewport(1440)
  mockTargets()
  renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem?tab=c2' })
  expect(await screen.findByText('Vườn rau 1')).toBeInTheDocument()
})

it('tìm theo tên không dấu lọc tại chỗ', async () => {
  setViewport(1440)
  const ids: string[] = []
  mockTargets(ids)
  const { user } = renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  await screen.findByText('P101')
  await user.type(screen.getByLabelText('Tìm theo tên'), 'hoi truong')
  await waitFor(() => expect(screen.queryByText('P101')).not.toBeInTheDocument())
  expect(screen.getByText('Hội trường')).toBeInTheDocument()
  expect(ids).toEqual(['c1'])
})

it('chưa có nội dung chấm nào', async () => {
  setViewport(1440)
  server.use(http.get('*/api/v1/scoring/categories', () => HttpResponse.json([])))
  renderWithProviders(<ScoringPage />, { me: teacher, route: '/cham-diem' })
  expect(await screen.findByText('Chưa có nội dung chấm nào')).toBeInTheDocument()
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
