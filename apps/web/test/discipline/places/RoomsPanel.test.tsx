import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { RoomDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { RoomsPanel } from '../../../src/pages/discipline/places/RoomsPanel'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const room: RoomDto = {
  id: 'r1',
  name: 'P101',
  kind: 'DORM',
  scoringEnabled: true,
  classId: null,
  className: null,
  classDeleted: false
}
const admin = makeMe({ user: { role: 'ADMIN' } })

const setup = (rooms: RoomDto[] = [room], total = rooms.length, queries: string[] = []) =>
  server.use(
    http.get('*/api/v1/rooms/list', ({ request }) => {
      queries.push(new URL(request.url).search)
      return HttpResponse.json({ items: rooms, total })
    }),
    http.get('*/api/v1/classes', () => HttpResponse.json([]))
  )

it('Sửa đổi Loại/Chấm điểm trong form gửi PATCH đủ trường', async () => {
  setViewport(1440)
  setup()
  let body: unknown
  server.use(
    http.patch('*/api/v1/rooms/r1', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(room)
    })
  )
  const { user } = renderWithProviders(<RoomsPanel />, { me: admin })
  await screen.findByText('P101')
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  await user.click(await screen.findByRole('switch', { name: 'Bật chấm' }))
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() =>
    expect(body).toEqual({ name: 'P101', kind: 'DORM', classId: null, scoringEnabled: false })
  )
})

it('bộ lọc chỉ gửi khi bấm Tìm kiếm, đổi trang gửi page=2, Xuất Excel theo bộ lọc', async () => {
  setViewport(1440)
  const queries: string[] = []
  setup([room], 31, queries)
  const { user } = renderWithProviders(<RoomsPanel />, { me: admin })
  await screen.findByText('P101')
  const n = queries.length
  await user.type(screen.getByRole('textbox', { name: 'Tên phòng' }), 'P1')
  expect(queries.length).toBe(n)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => expect(queries.at(-1)).toContain('q=P1'))
  expect(screen.getByRole('link', { name: /Xuất Excel/ })).toHaveAttribute(
    'href',
    '/api/v1/rooms/list/export?q=P1'
  )
  await user.click(screen.getByRole('button', { name: 'Trang 2' }))
  await waitFor(() => expect(queries.at(-1)).toContain('page=2'))
})

for (const n of [12, 0]) {
  it(`xóa hiện "${n} lần chấm điểm bị ảnh hưởng" trước khi DELETE`, async () => {
    setViewport(1440)
    setup()
    let deletes = 0
    server.use(
      http.get('*/api/v1/rooms/r1/delete-impact', () => HttpResponse.json({ evaluations: n })),
      http.delete('*/api/v1/rooms/r1', () => {
        deletes++
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user } = renderWithProviders(<RoomsPanel />, { me: admin })
    const row = (await screen.findByText('P101')).closest('tr')!
    await user.click(within(row).getByRole('button', { name: 'Xóa' }))
    expect(
      await screen.findByText(`${n} lần chấm điểm bị ảnh hưởng. Bạn có chắc chắn?`)
    ).toBeInTheDocument()
    expect(deletes).toBe(0)
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))
    await waitFor(() => expect(deletes).toBe(1))
  })
}

it('409 name_taken hiện ở form Thêm phòng', async () => {
  setViewport(1440)
  setup()
  server.use(
    http.post('*/api/v1/rooms', () =>
      HttpResponse.json(
        { error: { code: 'name_taken', message: 'Tên phòng đã tồn tại' } },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<RoomsPanel />, { me: admin })
  expect(await screen.findByRole('button', { name: /Nhập Excel/ })).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: /Thêm phòng/ }))
  await user.type(await screen.findByRole('textbox', { name: 'Tên' }), 'p101')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Tên phòng đã tồn tại')).toBeInTheDocument()
})

it('lớp đã xóa hiện "(đã xóa)"', async () => {
  setViewport(1440)
  setup([{ ...room, classId: 'c1', className: '10A1', classDeleted: true }])
  renderWithProviders(<RoomsPanel />, { me: admin })
  expect(await screen.findByText('10A1 (đã xóa)')).toBeInTheDocument()
})

it('375px hiện thẻ', async () => {
  setViewport(375)
  setup()
  renderWithProviders(<RoomsPanel />, { me: admin })
  expect(await screen.findByText('P101')).toBeInTheDocument()
  expect(document.querySelector('table')).toBeNull()
})
