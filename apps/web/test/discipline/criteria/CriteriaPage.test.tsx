import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { CriterionDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { CriteriaPage } from '../../../src/pages/discipline/criteria/CriteriaPage'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const me = makeMe({ user: { role: 'ADMIN' } })
const dorm: CriterionDto = { id: 'k1', tab: 'DORM', name: 'Nội vụ', maxScore: 5 }
const RANGE_MSG = 'Điểm tối đa phải là bội số của 0.5, trong (0, 100]'
const queries: URLSearchParams[] = []

function base(total = 1) {
  queries.length = 0
  server.use(
    http.get('*/api/v1/criteria/list', ({ request }) => {
      queries.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items: [dorm], total })
    })
  )
}

it('hiện bảng, Mục theo nhãn tiếng Việt', async () => {
  setViewport(1440)
  base()
  renderWithProviders(<CriteriaPage />, { me })
  expect(await screen.findByText('Nội vụ')).toBeInTheDocument()
  expect(screen.getAllByText('Kí túc').length).toBeGreaterThan(0)
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm; Xuất Excel dùng bộ lọc đã áp dụng', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<CriteriaPage />, { me, route: '/ne-nep/tieu-chi' })
  await screen.findByText('Nội vụ')
  const before = queries.length
  await user.type(screen.getByRole('textbox', { name: 'Tên tiêu chí' }), 'nội')
  expect(queries.length).toBe(before)
  const link = () => screen.getByRole('link', { name: /Xuất Excel/ })
  expect(link()).not.toHaveAttribute('href', expect.stringContaining('q='))
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(queries.at(-1)?.get('q')).toBe('nội'))
  expect(link()).toHaveAttribute('href', expect.stringContaining('/api/v1/criteria/list/export?'))
  expect(link()).toHaveAttribute('href', expect.stringContaining('q='))
})

it('đổi trang gửi page=2', async () => {
  setViewport(1440)
  base(40)
  const { user } = renderWithProviders(<CriteriaPage />, { me, route: '/ne-nep/tieu-chi' })
  await screen.findByText('Nội vụ')
  await user.click(within(await screen.findByTitle('2')).getByText('2'))
  await waitFor(() => expect(queries.at(-1)?.get('page')).toBe('2'))
})

it('Thêm mới: điểm 2.3 báo lỗi, 0.5 gửi đúng body', async () => {
  setViewport(1440)
  base()
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/criteria', async ({ request }) => {
      const b = await request.json()
      bodies.push(b)
      return HttpResponse.json({ id: 'k2', ...(b as object) }, { status: 201 })
    })
  )
  const { user } = renderWithProviders(<CriteriaPage />, { me })
  await screen.findByText('Nội vụ')
  expect(await screen.findByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByRole('textbox', { name: 'Tên tiêu chí' }), 'Vệ sinh')
  const score = within(dialog).getByRole('spinbutton', { name: 'Điểm tối đa' })
  await user.type(score, '2.3')
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  expect(await within(dialog).findByText(RANGE_MSG)).toBeInTheDocument()
  expect(bodies).toHaveLength(0)
  await user.clear(score)
  await user.type(score, '0.5')
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(bodies).toEqual([{ tab: 'DORM', name: 'Vệ sinh', maxScore: 0.5 }]))
})

it('Sửa gửi PATCH; 409 name_taken hiện thông điệp', async () => {
  setViewport(1440)
  base()
  server.use(
    http.patch('*/api/v1/criteria/k1', () =>
      HttpResponse.json(
        { error: { code: 'name_taken', message: 'Tên đã tồn tại' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<CriteriaPage />, { me })
  await screen.findByText('Nội vụ')
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  const dialog = await screen.findByRole('dialog')
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Tên đã tồn tại')).toBeInTheDocument()
})

it('Xóa cần xác nhận rồi gọi DELETE', async () => {
  setViewport(1440)
  base()
  let deleted = 0
  server.use(
    http.delete('*/api/v1/criteria/k1', () => {
      deleted++
      return new HttpResponse(null, { status: 204 })
    })
  )
  const { user } = renderWithProviders(<CriteriaPage />, { me })
  await screen.findByText('Nội vụ')
  await user.click(screen.getByRole('button', { name: 'Xóa' }))
  expect(deleted).toBe(0)
  const buttons = await screen.findAllByRole('button', { name: /^(OK|Xóa|Đồng ý)$/ })
  await user.click(buttons[buttons.length - 1]!)
  await waitFor(() => expect(deleted).toBe(1))
})

it('viewport 375 hiện thẻ', async () => {
  setViewport(375)
  base()
  renderWithProviders(<CriteriaPage />, { me })
  expect(await screen.findByText('Nội vụ')).toBeInTheDocument()
  expect(document.querySelector('table')).toBeNull()
})
