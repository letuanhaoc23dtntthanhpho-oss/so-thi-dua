import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { AcademicsPage } from '../../src/pages/academics/AcademicsPage'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

let announcementGets = 0
beforeEach(() => {
  announcementGets = 0
  setViewport(1440)
  server.use(
    http.get('*/api/v1/timetable', () =>
      HttpResponse.json({ classId: 'c1', className: '10A1', slots: [] })
    ),
    http.get('*/api/v1/classes', () => HttpResponse.json([])),
    http.get('*/api/v1/announcements', () => {
      announcementGets++
      return HttpResponse.json({ items: [], total: 0, unreadCount: 3 })
    })
  )
})

it('HS: nhãn tab Thông báo có số chưa đọc', async () => {
  renderWithProviders(<AcademicsPage />, { me: makeMe(), route: '/hoc-vu' })
  const tab = await screen.findByRole('tab', { name: /Thông báo/ })
  await waitFor(() => expect(tab).toHaveTextContent('3'))
})

it('Bảo vệ không gọi GET /announcements', async () => {
  renderWithProviders(<AcademicsPage />, {
    me: makeMe({ user: { role: 'GUARD', classId: null, className: null } }),
    route: '/hoc-vu/ra-vao-truong'
  })
  await new Promise((r) => setTimeout(r, 100))
  expect(announcementGets).toBe(0)
})

it('HS vào /hoc-vu ⇒ /hoc-vu/thoi-khoa-bieu', async () => {
  const { router } = renderWithProviders(<AcademicsPage />, { me: makeMe(), route: '/hoc-vu' })
  await screen.findByRole('tablist')
  expect(router.state.location.pathname).toBe('/hoc-vu/thoi-khoa-bieu')
})

it('Bảo vệ ⇒ /hoc-vu/ra-vao-truong, không có thanh tab', async () => {
  const { router } = renderWithProviders(<AcademicsPage />, {
    me: makeMe({ user: { role: 'GUARD', classId: null, className: null } }),
    route: '/hoc-vu/thoi-khoa-bieu'
  })
  await waitFor(() => expect(router.state.location.pathname).toBe('/hoc-vu/ra-vao-truong'))
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(screen.queryByRole('group', { name: 'Mục Học vụ' })).toBeNull()
})

it('link cũ /hoc-vu/ra-ngoai ⇒ /hoc-vu/ra-vao-truong, giữ query (D-120)', async () => {
  const { router } = renderWithProviders(<AcademicsPage />, {
    me: makeMe({ user: { role: 'GUARD', classId: null, className: null } }),
    route: '/hoc-vu/ra-ngoai?id=abc'
  })
  await waitFor(() => expect(router.state.location.pathname).toBe('/hoc-vu/ra-vao-truong'))
  expect(router.state.location.search).toBe('?id=abc')
})

it('GV vào tab không được phép ⇒ /hoc-vu/thoi-khoa-bieu', async () => {
  const { router } = renderWithProviders(<AcademicsPage />, {
    me: makeMe({ user: { role: 'TEACHER', classId: null, className: null } }),
    route: '/hoc-vu/ra-vao-truong'
  })
  await waitFor(() => expect(router.state.location.pathname).toBe('/hoc-vu/thoi-khoa-bieu'))
})

it('màn hẹp: Segmented, không có tablist', async () => {
  setViewport(390)
  renderWithProviders(<AcademicsPage />, { me: makeMe(), route: '/hoc-vu' })
  expect(await screen.findByLabelText('Mục Học vụ')).toBeInTheDocument()
  expect(screen.queryByRole('tablist')).toBeNull()
})

it('màn rộng: tablist 3 tab', async () => {
  renderWithProviders(<AcademicsPage />, { me: makeMe(), route: '/hoc-vu' })
  expect(await screen.findAllByRole('tab')).toHaveLength(3)
})

it('đường dẫn cũ /hoc-vu/lich ⇒ /hoc-vu/thoi-khoa-bieu', async () => {
  const { router } = renderWithProviders(<AcademicsPage />, {
    me: makeMe(),
    route: '/hoc-vu/lich'
  })
  await waitFor(() => expect(router.state.location.pathname).toBe('/hoc-vu/thoi-khoa-bieu'))
})
