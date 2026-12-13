import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { AssignPage } from '../../src/pages/staff-eval/AssignPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { assignments, meWith, task } from './fixtures'

const me = meWith('TEACHER', { reviewStaff: true })
let puts: {
  members: { userId: string; baseRevision: number | null; tasks: Record<string, unknown>[] }[]
}[] = []
let putStatus = 200

beforeEach(() => {
  puts = []
  putStatus = 200
  setViewport(1440)
  server.use(
    http.get('*/api/v1/staff-eval/rows', () =>
      HttpResponse.json({
        month: '2026-12',
        departments: [],
        rows: [],
        teamDeadline: '2027-01-05T17:00:00Z'
      })
    ),
    http.get('*/api/v1/staff-eval/assignments', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month')
      if (month === '2026-11')
        return HttpResponse.json({
          ...assignments([
            {
              tasks: [task({ id: 'old1', name: 'Dạy học trên lớp', assigned: 16 })],
              evaluationId: 'eo',
              revision: 4
            }
          ]),
          month
        })
      return HttpResponse.json(assignments([{ fullName: 'Hoa' }, { fullName: 'Lan' }]))
    }),
    http.put('*/api/v1/staff-eval/assignments', async ({ request }) => {
      puts.push((await request.json()) as never)
      if (putStatus === 409)
        return HttpResponse.json(
          {
            error: { code: 'evaluation_conflict', message: 'Phiếu vừa được cập nhật, hãy tải lại' }
          },
          { status: 409 }
        )
      return HttpResponse.json(assignments([{ fullName: 'Hoa' }, { fullName: 'Lan' }]))
    })
  )
})

it('chép từ tháng trước bỏ id rồi lưu một lần các người đã đổi', async () => {
  const { user } = renderWithProviders(<AssignPage />, { me })
  await screen.findByRole('list', { name: 'Danh sách người' })
  await user.click(screen.getByRole('button', { name: 'Chép từ tháng trước' }))
  await screen.findByLabelText('Số lượng: Dạy học trên lớp')
  await user.click(screen.getByRole('button', { name: /Lưu việc của 1 người/ }))
  await waitFor(() => expect(puts).toHaveLength(1))
  const m = puts[0]!.members
  expect(m).toHaveLength(1)
  expect(m[0]!.userId).toBe('u1')
  expect(m[0]!.baseRevision).toBeNull()
  expect(m[0]!.tasks[0]).toMatchObject({ name: 'Dạy học trên lớp', assigned: 16, workItemId: 'w1' })
  expect(m[0]!.tasks[0]).not.toHaveProperty('id')
})

it('409 không biết ai: báo, giữ dữ liệu đang nhập, Tải lại cũng không xóa phần sửa của ai', async () => {
  putStatus = 409
  const { user } = renderWithProviders(<AssignPage />, { me })
  await screen.findByRole('list', { name: 'Danh sách người' })
  await user.click(screen.getByRole('button', { name: 'Thêm việc tự do' }))
  await user.type(screen.getByLabelText('Tên việc tự do'), 'Trực thi')
  await user.type(screen.getByLabelText('Đơn vị: Trực thi'), 'buổi')
  await user.click(screen.getByRole('button', { name: /Lưu việc của 1 người/ }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Phiếu vừa được cập nhật, hãy tải lại')
  expect(screen.getByLabelText('Tên việc tự do')).toHaveValue('Trực thi')
  await user.click(within(alert).getByRole('button', { name: 'Tải lại' }))
  await new Promise((r) => setTimeout(r, 400))
  expect(screen.getByLabelText('Tên việc tự do')).toHaveValue('Trực thi')
})

it('điện thoại: báo dùng máy tính', async () => {
  setViewport(375)
  renderWithProviders(<AssignPage />, { me })
  expect(await screen.findByText('Giao việc cần dùng máy tính')).toBeInTheDocument()
})

it('409 nêu tên người xung đột: lưu tiếp được phần của người khác, Xem bản mới chỉ đổi người đó', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/assignments', () =>
      HttpResponse.json(
        assignments([
          { fullName: 'Hoa', revision: 7, evaluationId: 'e1' },
          { fullName: 'Lan', revision: 9, evaluationId: 'e2' }
        ])
      )
    ),
    http.put('*/api/v1/staff-eval/assignments', async ({ request }) => {
      const body = (await request.json()) as (typeof puts)[number]
      puts.push(body)
      if (body.members.some((m) => m.userId === 'u1'))
        return HttpResponse.json(
          {
            error: {
              code: 'evaluation_conflict',
              message: 'Phiếu vừa được cập nhật, hãy tải lại',
              details: { members: [{ userId: 'u1', fullName: 'Hoa' }] }
            }
          },
          { status: 409 }
        )
      return HttpResponse.json(assignments([]))
    })
  )
  const { user } = renderWithProviders(<AssignPage />, { me })
  const list = await screen.findByRole('list', { name: 'Danh sách người' })
  for (const name of ['Hoa', 'Lan']) {
    await user.click(within(list).getByText(name))
    await user.click(screen.getByRole('button', { name: 'Thêm việc tự do' }))
    await user.type(screen.getByLabelText('Tên việc tự do'), `Việc ${name}`)
    await user.type(screen.getByLabelText(`Đơn vị: Việc ${name}`), 'buổi')
  }
  await user.click(screen.getByRole('button', { name: /Lưu việc của 2 người/ }))
  const alert = await screen.findByText('Có người vừa được cập nhật bởi người khác')
  expect(alert).toBeInTheDocument()
  // baseRevision lấy lúc bắt đầu sửa từng người
  expect(puts[0]!.members.map((m) => m.baseRevision)).toEqual([7, 9])
  const save = await screen.findByRole('button', { name: /Lưu việc của 1 người/ })
  await user.click(save)
  await waitFor(() => expect(puts).toHaveLength(2))
  expect(puts[1]!.members.map((m) => m.userId)).toEqual(['u2'])
  expect(screen.getByRole('button', { name: 'Xem bản mới của Hoa' })).toBeInTheDocument()
})

it('ô số lượng hiểu dấu phẩy kiểu Việt, báo lỗi tại ô khi quá 2 chữ số lẻ', async () => {
  const { user } = renderWithProviders(<AssignPage />, { me })
  await screen.findByRole('list', { name: 'Danh sách người' })
  await user.click(screen.getByRole('button', { name: 'Thêm việc tự do' }))
  await user.type(screen.getByLabelText('Tên việc tự do'), 'Trực')
  await user.type(screen.getByLabelText('Đơn vị: Trực'), 'buổi')
  const qty = screen.getByLabelText('Số lượng: Trực')
  await user.clear(qty)
  await user.type(qty, '1,555')
  expect(await screen.findByText('Tối đa 2 chữ số sau dấu phẩy')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Lưu việc của 1 người/ })).toBeDisabled()
  await user.clear(qty)
  await user.type(qty, '1.234,5')
  await user.click(screen.getByRole('button', { name: /Lưu việc của 1 người/ }))
  await waitFor(() => expect(puts).toHaveLength(1))
  expect(puts[0]!.members[0]!.tasks[0]).toMatchObject({ assigned: 1234.5 })
})

it('chép tháng trước giữ người đang "Không đánh giá" và báo số người bỏ qua', async () => {
  server.use(
    http.get('*/api/v1/staff-eval/assignments', ({ request }) => {
      const month = new URL(request.url).searchParams.get('month')
      const prev = [{ id: 'o1', name: 'Dạy' }]
      if (month === '2026-11')
        return HttpResponse.json(
          assignments([
            { fullName: 'Hoa', tasks: prev.map((p) => task({ id: p.id, name: p.name })) },
            { fullName: 'Lan', tasks: prev.map((p) => task({ id: 'o2', name: p.name })) }
          ])
        )
      return HttpResponse.json(
        assignments([{ fullName: 'Hoa' }, { fullName: 'Lan', excludedReason: 'Thai sản' }])
      )
    })
  )
  const { user } = renderWithProviders(<AssignPage />, { me })
  await screen.findByRole('list', { name: 'Danh sách người' })
  await user.click(screen.getByRole('button', { name: 'Chép từ tháng trước cho cả tổ' }))
  expect(await screen.findByText(/bỏ qua 1 người đang để "Không đánh giá"/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Lưu việc của 1 người/ }))
  await waitFor(() => expect(puts).toHaveLength(1))
  expect(puts[0]!.members.map((m) => m.userId)).toEqual(['u1'])
})
