import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { DepartmentsPanel } from '../../src/pages/manage/DepartmentsPanel'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const admin = makeMe({ user: { role: 'ADMIN' } })
const detail = {
  id: 'd1',
  name: 'Toán',
  leaderId: 'a',
  members: [
    { id: 'a', fullName: 'Cô Lan', email: 'a@x.vn', isLeader: true },
    { id: 'b', fullName: 'Thầy Bình', email: 'b@x.vn', isLeader: false }
  ]
}

function setup() {
  server.use(
    http.get('*/api/v1/departments/list', () =>
      HttpResponse.json({
        items: [{ id: 'd1', name: 'Toán', leaderName: 'Cô Lan', memberCount: 2 }],
        total: 1
      })
    ),
    http.get('*/api/v1/departments/d1', () => HttpResponse.json(detail)),
    http.get('*/api/v1/teachers', ({ request }) => {
      const dept = new URL(request.url).searchParams.get('department')
      return HttpResponse.json(
        dept === 'none'
          ? [{ id: 'z', fullName: 'Thầy Z', email: 'z@x.vn', department: null }]
          : [{ id: 'z', fullName: 'Thầy Z', email: 'z@x.vn', department: null }]
      )
    })
  )
}

it('nhóm "Chưa có tổ" liệt kê GV không có Tổ', async () => {
  setViewport(1440)
  setup()
  renderWithProviders(<DepartmentsPanel />, { me: admin })
  expect(await screen.findByText('Thầy Z')).toBeInTheDocument()
  expect(screen.getByText('Chưa có tổ')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
})

it('Select trưởng chỉ liệt kê thành viên; đổi trưởng gọi PUT leader', async () => {
  setViewport(1440)
  setup()
  let body: unknown
  server.use(
    http.put('*/api/v1/departments/d1/leader', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ ...detail, leaderId: 'b' })
    })
  )
  const { user } = renderWithProviders(<DepartmentsPanel />, { me: admin })
  await user.click(await screen.findByRole('button', { name: 'Thành viên' }))
  const drawer = await screen.findByRole('dialog')
  await user.click(await within(drawer).findByRole('combobox', { name: 'Tổ trưởng' }))
  const options = Array.from(document.querySelectorAll('.ant-select-item-option')).map(
    (o) => o.textContent
  )
  expect(options).toEqual(['Cô Lan', 'Thầy Bình'])
  await user.click(document.querySelector('.ant-select-item-option[title="Thầy Bình"]')!)
  await waitFor(() => expect(body).toEqual({ userId: 'b' }))
}, 60_000)

it('400 leader_not_member hiện thông điệp', async () => {
  setViewport(1440)
  setup()
  server.use(
    http.put('*/api/v1/departments/d1/leader', () =>
      HttpResponse.json(
        { error: { code: 'leader_not_member', message: 'Không phải thành viên Tổ' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<DepartmentsPanel />, { me: admin })
  await user.click(await screen.findByRole('button', { name: 'Thành viên' }))
  const drawer = await screen.findByRole('dialog')
  await user.click(await within(drawer).findByRole('combobox', { name: 'Tổ trưởng' }))
  await user.click(document.querySelector('.ant-select-item-option[title="Thầy Bình"]')!)
  expect(await screen.findByText('Không phải thành viên Tổ')).toBeInTheDocument()
}, 60_000)

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; Xuất Excel dùng bộ lọc đã áp dụng', async () => {
  setViewport(1440)
  setup()
  const queries: string[] = []
  server.use(
    http.get('*/api/v1/departments/list', ({ request }) => {
      queries.push(new URL(request.url).search)
      return HttpResponse.json({
        items: [{ id: 'd1', name: 'Toán', leaderName: 'Cô Lan', memberCount: 2 }],
        total: 31
      })
    })
  )
  const { user } = renderWithProviders(<DepartmentsPanel />, { me: admin })
  await screen.findByText('Cô Lan')
  const n = queries.length
  await user.type(screen.getByRole('textbox', { name: 'Tên Tổ' }), 'To')
  expect(queries.length).toBe(n)
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    '/api/v1/departments/list/export'
  )
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(queries.at(-1)).toContain('q=To'))
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    '/api/v1/departments/list/export?q=To'
  )
  await user.click(screen.getByRole('button', { name: 'Trang 2' }))
  await waitFor(() => expect(queries.at(-1)).toContain('page=2'))
})

it('Sửa gửi PATCH', async () => {
  setViewport(1440)
  setup()
  let patch: unknown
  server.use(
    http.get('*/api/v1/departments/list', () =>
      HttpResponse.json({
        items: [{ id: 'd1', name: 'Toán', leaderName: 'Cô Lan', memberCount: 2 }],
        total: 1
      })
    ),
    http.patch('*/api/v1/departments/d1', async ({ request }) => {
      patch = await request.json()
      return HttpResponse.json(detail)
    })
  )
  const { user } = renderWithProviders(<DepartmentsPanel />, { me: admin })
  await screen.findByText('Cô Lan')
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  const input = await screen.findByRole('textbox', { name: 'Tên' })
  await user.clear(input)
  await user.type(input, 'Toán 2')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(patch).toEqual({ name: 'Toán 2' }))
})

it('375px hiện thẻ', async () => {
  setViewport(375)
  setup()
  renderWithProviders(<DepartmentsPanel />, { me: admin })
  expect(await screen.findByText('Cô Lan')).toBeInTheDocument()
  expect(document.querySelector('table')).toBeNull()
})
