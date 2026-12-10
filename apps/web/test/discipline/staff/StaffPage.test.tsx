import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DisciplineTeachersTab } from '../../../src/pages/discipline/staff/DisciplineTeachersTab'
import { RedFlagsTab } from '../../../src/pages/discipline/staff/RedFlagsTab'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const admin = makeMe({ user: { role: 'ADMIN' } })
const an = { id: 's1', fullName: 'Lò Văn An', email: 'an@x.vn', classId: 'c1', className: '10A1' }
const lan = {
  id: 't1',
  fullName: 'Trần Thị Lan',
  email: 'lan@x.vn',
  departmentName: 'Toán'
}
const rfQueries: URLSearchParams[] = []
const dtQueries: URLSearchParams[] = []

function base(total = 1) {
  rfQueries.length = 0
  dtQueries.length = 0
  server.use(
    http.get('*/api/v1/classes', () => HttpResponse.json([{ id: 'c1', name: '10A1' }])),
    http.get('*/api/v1/departments', () => HttpResponse.json([{ id: 'd1', name: 'Toán' }])),
    http.get('*/api/v1/admin/students/red-flags', ({ request }) => {
      rfQueries.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items: [an], total })
    }),
    http.get('*/api/v1/admin/discipline-teachers/list', ({ request }) => {
      dtQueries.push(new URL(request.url).searchParams)
      return HttpResponse.json({ items: [lan], total })
    })
  )
}

it('Cờ đỏ: lọc chỉ gửi khi Tìm kiếm, Xuất Excel theo bộ lọc, đổi trang', async () => {
  setViewport(1440)
  base(40)
  const { user } = renderWithProviders(<RedFlagsTab />, {
    me: admin,
    route: '/ne-nep/nhan-su/co-do'
  })
  await screen.findByText('Lò Văn An')
  const before = rfQueries.length
  await user.type(screen.getByRole('textbox', { name: 'Họ tên / email' }), 'an')
  expect(rfQueries.length).toBe(before)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(rfQueries.at(-1)?.get('q')).toBe('an'))
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    expect.stringContaining('/api/v1/admin/students/red-flags/export?')
  )
  await user.click(within(await screen.findByTitle('2')).getByText('2'))
  await waitFor(() => expect(rfQueries.at(-1)?.get('page')).toBe('2'))
})

it('Cờ đỏ: Thêm mới tìm học sinh (debounce) rồi PUT value=true', async () => {
  setViewport(1440)
  base()
  const qs: string[] = []
  const puts: unknown[] = []
  server.use(
    http.get('*/api/v1/admin/students', ({ request }) => {
      qs.push(new URL(request.url).search)
      return HttpResponse.json([{ ...an, id: 's2', fullName: 'Vì Thị Bình', isRedFlag: false }])
    }),
    http.put('*/api/v1/admin/students/:id/red-flag', async ({ request, params }) => {
      puts.push([params.id, await request.json()])
      return HttpResponse.json({ ...an, isRedFlag: true })
    })
  )
  const { user } = renderWithProviders(<RedFlagsTab />, {
    me: admin,
    route: '/ne-nep/nhan-su/co-do'
  })
  await screen.findByText('Lò Văn An')
  expect(await screen.findByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Thêm mới/ }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByRole('combobox', { name: 'Học sinh' }), 'bình')
  await user.click(await screen.findByTitle('Vì Thị Bình — 10A1'))
  expect(qs.filter((s) => s.startsWith('?q='))).toHaveLength(1)
  await user.click(within(dialog).getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(puts).toEqual([['s2', { value: true }]]))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await user.click(screen.getByRole('button', { name: 'Bỏ Cờ đỏ' }))
  const ok = await screen.findAllByRole('button', { name: /^(OK|Đồng ý|Bỏ Cờ đỏ)$/ })
  await user.click(ok[ok.length - 1]!)
  await waitFor(() => expect(puts).toContainEqual(['s1', { value: false }]))
})

it('GV phụ trách nề nếp (tab): lọc theo Tổ và xuất Excel', async () => {
  setViewport(1440)
  base()
  const { user } = renderWithProviders(<DisciplineTeachersTab />, {
    me: admin,
    route: '/ne-nep/nhan-su/gv-ne-nep'
  })
  await screen.findByText('Trần Thị Lan')
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    expect.stringContaining('/api/v1/admin/discipline-teachers/list/export')
  )
  await user.type(screen.getByRole('textbox', { name: 'Họ tên / email' }), 'lan')
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(dtQueries.at(-1)?.get('q')).toBe('lan'))
})

it('GV nề nếp không thấy tab GV phụ trách nề nếp', async () => {
  setViewport(1440)
  base()
  const { router } = renderWithProviders(<div />, {
    me: makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } })
  })
  await router.navigate('/ne-nep/nhan-su/co-do')
  await screen.findByText('Lò Văn An')
  expect(screen.queryByRole('tab', { name: 'GV phụ trách nề nếp' })).toBeNull()
})

it('viewport 375 hiện thẻ', async () => {
  setViewport(375)
  base()
  renderWithProviders(<RedFlagsTab />, { me: admin, route: '/ne-nep/nhan-su/co-do' })
  expect(await screen.findByText('Lò Văn An')).toBeInTheDocument()
  expect(document.querySelector('table')).toBeNull()
})
