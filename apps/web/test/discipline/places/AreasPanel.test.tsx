import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import type { AreaDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { AreasPanel } from '../../../src/pages/discipline/places/AreasPanel'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const area: AreaDto = {
  id: 'a1',
  name: 'Sân trường',
  classId: null,
  className: null,
  classDeleted: false
}
const admin = makeMe({ user: { role: 'ADMIN' } })

function setup(queries: string[] = []) {
  server.use(
    http.get('*/api/v1/areas/list', ({ request }) => {
      queries.push(new URL(request.url).search)
      return HttpResponse.json({ items: [area], total: 31 })
    }),
    http.get('*/api/v1/classes', () => HttpResponse.json([]))
  )
}

it('bộ lọc chỉ gửi khi Tìm kiếm; đổi trang; Xuất Excel theo bộ lọc', async () => {
  setViewport(1440)
  const queries: string[] = []
  setup(queries)
  const { user } = renderWithProviders(<AreasPanel />, { me: admin })
  await screen.findByText('Sân trường')
  const n = queries.length
  await user.type(screen.getByRole('textbox', { name: 'Tên khu vực' }), 'Sân')
  expect(queries.length).toBe(n)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(queries.at(-1)).toContain('q=S'))
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    expect.stringContaining('/api/v1/areas/list/export?q=')
  )
  await user.click(screen.getByRole('button', { name: 'Trang 2' }))
  await waitFor(() => expect(queries.at(-1)).toContain('page=2'))
})

it('Thêm mới gửi POST đúng body; Sửa gửi PATCH', async () => {
  setViewport(1440)
  setup()
  let post: unknown
  let patch: unknown
  server.use(
    http.post('*/api/v1/areas', async ({ request }) => {
      post = await request.json()
      return HttpResponse.json(area, { status: 201 })
    }),
    http.patch('*/api/v1/areas/a1', async ({ request }) => {
      patch = await request.json()
      return HttpResponse.json(area)
    })
  )
  const { user } = renderWithProviders(<AreasPanel />, { me: admin })
  expect(await screen.findByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: /Thêm khu vực/ }))
  await user.type(await screen.findByRole('textbox', { name: 'Tên' }), 'Hành lang')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(post).toEqual({ name: 'Hành lang', classId: null }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  const input = await screen.findByRole('textbox', { name: 'Tên' })
  await user.clear(input)
  await user.type(input, 'Sân 2')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(patch).toEqual({ name: 'Sân 2', classId: null }))
})

it('375px hiện thẻ', async () => {
  setViewport(375)
  setup()
  renderWithProviders(<AreasPanel />, { me: admin })
  expect(await screen.findByText('Sân trường')).toBeInTheDocument()
  expect(document.querySelector('table')).toBeNull()
})
