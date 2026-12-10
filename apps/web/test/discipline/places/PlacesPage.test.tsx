import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PlacesPage } from '../../../src/pages/discipline/places/PlacesPage'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const gvNeNep = makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true, classId: null } })

function mock() {
  server.use(
    http.get('*/api/v1/rooms/list', () => HttpResponse.json({ items: [], total: 0 })),
    http.get('*/api/v1/areas/list', () => HttpResponse.json({ items: [], total: 0 })),
    http.get('*/api/v1/classes', () => HttpResponse.json([]))
  )
}

it('hiện 2 tab Phòng và Khu vực, đổi tab đồng bộ ?tab=', async () => {
  setViewport(1440)
  mock()
  const { user, router } = renderWithProviders(<PlacesPage />, {
    me: gvNeNep,
    route: '/ne-nep/phong-khu-vuc'
  })
  expect(await screen.findByRole('tab', { name: 'Phòng' })).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Khu vực' }))
  await waitFor(() => expect(router.state.location.search).toBe('?tab=khu-vuc'))
})

it('mở thẳng tab Khu vực qua URL', async () => {
  setViewport(1440)
  mock()
  renderWithProviders(<PlacesPage />, {
    me: gvNeNep,
    route: '/ne-nep/phong-khu-vuc?tab=khu-vuc'
  })
  const tab = await screen.findByRole('tab', { name: 'Khu vực' })
  expect(tab).toHaveAttribute('aria-selected', 'true')
})

it('không có quyền managePlaces ⇒ chuyển về trang chủ', async () => {
  setViewport(1440)
  mock()
  const { router } = renderWithProviders(<PlacesPage />, {
    me: makeMe(),
    route: '/ne-nep/phong-khu-vuc'
  })
  await waitFor(() => expect(router.state.location.pathname).not.toBe('/ne-nep/phong-khu-vuc'))
})
