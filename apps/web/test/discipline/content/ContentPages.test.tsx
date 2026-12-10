import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { CriterionDto, ScoringCategoryDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ContentListPage } from '../../../src/pages/discipline/content/ContentListPage'
import { CriteriaSheet, levelPointsText } from '../../../src/pages/discipline/content/CriteriaSheet'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const me = makeMe({ user: { role: 'ADMIN' } })
const noiVu: ScoringCategoryDto = {
  id: 'cat1',
  name: 'Nội vụ',
  targetKind: 'CUSTOM',
  sortOrder: 0,
  targetCount: 2,
  criterionCount: 1
}
const neNep: ScoringCategoryDto = { ...noiVu, id: 'cat2', name: 'Nền nếp', targetKind: 'CLASS' }

const criterion: CriterionDto = {
  id: 'k1',
  categoryId: 'cat1',
  name: 'Vệ sinh',
  maxScore: 10,
  sortOrder: 0,
  levels: [
    { id: 'l1', code: 'V1', description: 'Rác chưa đổ', points: 0.25, unit: 'lỗi' },
    { id: 'l2', code: null, description: 'Phòng bẩn', points: 3, unit: null }
  ]
}

function base() {
  server.use(
    http.get('*/api/v1/scoring/categories/list', () =>
      HttpResponse.json({ items: [noiVu, neNep], total: 2 })
    ),
    http.get('*/api/v1/scoring/categories', () => HttpResponse.json([noiVu, neNep])),
    http.get('*/api/v1/classes', () => HttpResponse.json([])),
    http.get('*/api/v1/scoring/targets/list', () => HttpResponse.json({ items: [], total: 0 })),
    http.get('*/api/v1/criteria/list', () => HttpResponse.json({ items: [criterion], total: 1 })),
    http.get('*/api/v1/scoring/categories/:id/criteria', () => HttpResponse.json([criterion]))
  )
}

it('danh sách nội dung chấm + thêm mới gửi đúng body', async () => {
  setViewport(1440)
  base()
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/scoring/categories', async ({ request }) => {
      const b = await request.json()
      bodies.push(b)
      return HttpResponse.json({ ...noiVu, id: 'cat3', ...(b as object) }, { status: 201 })
    })
  )
  const { user } = renderWithProviders(<ContentListPage />, { me })
  expect(await screen.findByText('Nội vụ')).toBeInTheDocument()
  expect(screen.getByText('Danh sách riêng')).toBeInTheDocument()
  expect(screen.getByText('Theo lớp')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByRole('textbox', { name: 'Tên nội dung' }), 'Lao động')
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(bodies).toEqual([{ name: 'Lao động', targetKind: 'CUSTOM' }]))
})

it('nội dung CUSTOM có tab Đối tượng; nội dung CLASS thì ẩn', async () => {
  setViewport(1440)
  base()
  const a = renderWithProviders(<div />, { me })
  void a.router.navigate('/ne-nep/noi-dung/cat1')
  expect(await screen.findByRole('tab', { name: 'Đối tượng' })).toBeInTheDocument()
  a.unmount()
  const b = renderWithProviders(<div />, { me })
  void b.router.navigate('/ne-nep/noi-dung/cat2')
  expect(await screen.findByRole('tab', { name: 'Tiêu chí' })).toBeInTheDocument()
  expect(screen.queryByRole('tab', { name: 'Đối tượng' })).not.toBeInTheDocument()
})

it('form tiêu chí: thêm 2 mức gửi đúng body', async () => {
  setViewport(1440)
  base()
  const bodies: unknown[] = []
  server.use(
    http.post('*/api/v1/criteria', async ({ request }) => {
      const b = await request.json()
      bodies.push(b)
      return HttpResponse.json({ ...criterion, ...(b as object), levels: [] }, { status: 201 })
    })
  )
  const r = renderWithProviders(<div />, { me })
  void r.router.navigate('/ne-nep/noi-dung/cat1')
  await r.user.click(await screen.findByRole('tab', { name: 'Tiêu chí' }))
  await r.user.click(await screen.findByRole('button', { name: /Thêm mới/ }))
  const dialog = await screen.findByRole('dialog')
  await r.user.type(within(dialog).getByRole('textbox', { name: 'Tên tiêu chí' }), 'Gọn gàng')
  await r.user.type(within(dialog).getByRole('spinbutton', { name: 'Điểm tối đa' }), '10')
  const addLevel = within(dialog).getByRole('button', { name: /Thêm mức trừ/ })
  await r.user.click(addLevel)
  await r.user.click(addLevel)
  await r.user.type(within(dialog).getByRole('textbox', { name: 'Mã mức 1' }), 'V1')
  await r.user.type(within(dialog).getByRole('textbox', { name: 'Nội dung vi phạm 1' }), 'Lỗi nhẹ')
  await r.user.type(within(dialog).getByRole('spinbutton', { name: 'Điểm trừ 1' }), '0.25')
  await r.user.type(within(dialog).getByRole('textbox', { name: 'Đơn vị 1' }), 'lỗi')
  await r.user.type(within(dialog).getByRole('textbox', { name: 'Nội dung vi phạm 2' }), 'Lỗi nặng')
  await r.user.type(within(dialog).getByRole('spinbutton', { name: 'Điểm trừ 2' }), '3')
  await r.user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() =>
    expect(bodies).toEqual([
      {
        categoryId: 'cat1',
        name: 'Gọn gàng',
        maxScore: 10,
        levels: [
          { code: 'V1', description: 'Lỗi nhẹ', points: 0.25, unit: 'lỗi' },
          { code: null, description: 'Lỗi nặng', points: 3, unit: null }
        ]
      }
    ])
  )
})

it('CriteriaSheet: gộp ô theo tiêu chí, chuỗi mức trừ và mã mức', () => {
  setViewport(1440)
  renderWithProviders(<CriteriaSheet criteria={[criterion]} />, { me })
  const cell = screen.getByText('Vệ sinh').closest('td')
  expect(cell).toHaveAttribute('rowspan', '2')
  expect(screen.getByText('0,25 điểm/lỗi')).toBeInTheDocument()
  expect(screen.getByText('3 điểm')).toBeInTheDocument()
  expect(screen.getByText('(Mã V1)').tagName).toBe('B')
  expect(levelPointsText({ points: 1, unit: 'HS' })).toBe('1 điểm/HS')
})
