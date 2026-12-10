import { http, HttpResponse } from 'msw'
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ManagePage } from '../../src/pages/manage/ManagePage'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'

it('tab không hợp lệ chuyển tới tab đầu; không có tab thì về /', async () => {
  server.use(
    http.get('*/api/v1/health', () => HttpResponse.json({ status: 'ok' })),
    http.get('*/api/v1/approvals/users', () => HttpResponse.json({ items: [], total: 0 }))
  )
  const admin = renderWithProviders(<ManagePage />, {
    me: makeMe({ user: { role: 'ADMIN' } }),
    route: '/quan-ly/khong-co'
  })
  await screen.findByRole('tab', { name: 'Duyệt tài khoản' })
  expect(admin.router.state.location.pathname).toBe('/quan-ly/duyet')
  expect(screen.getByRole('tab', { name: 'Danh sách tài khoản' })).toBeInTheDocument()
  expect(screen.getAllByRole('tab')).toHaveLength(2)
  admin.unmount()

  const teacher = renderWithProviders(<ManagePage />, {
    me: makeMe({ user: { role: 'TEACHER' } }),
    route: '/quan-ly'
  })
  expect(teacher.router.state.location.pathname).not.toMatch(/^\/quan-ly/)
})
