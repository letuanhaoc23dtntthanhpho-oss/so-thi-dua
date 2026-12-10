import { http, HttpResponse } from 'msw'
import { configure, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import type { ApprovalUserDto } from '@sotd/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApprovalsTab } from '../../src/pages/manage/ApprovalsTab'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 8000 })

const base: ApprovalUserDto = {
  id: 's1',
  fullName: 'Lò Văn An',
  email: 'an@truong.vn',
  role: 'STUDENT',
  status: 'PENDING',
  classId: 'c1',
  className: '10A1',
  department: null,
  rejectCount: 0,
  lastRejectedAt: null,
  createdAt: '2026-12-09T01:00:00Z'
}
const teacher: ApprovalUserDto = {
  ...base,
  id: 't1',
  fullName: 'Cô Lan',
  role: 'TEACHER',
  classId: null,
  className: null
}
const admin = makeMe({ user: { role: 'ADMIN' } })
const classes = [
  { id: 'c1', name: '10A1', deletedAt: null, homeroomTeacher: null, monitor: null, studentCount: 3 }
]

let urls: URL[] = []
const list = (items: ApprovalUserDto[], total = items.length) => [
  http.get('*/api/v1/approvals/users', ({ request }) => {
    urls.push(new URL(request.url))
    return HttpResponse.json({ items, total })
  }),
  http.get('*/api/v1/classes', () => HttpResponse.json(classes))
]
const rowOf = (name: string) => within(screen.getByText(name).closest('tr') as HTMLElement)

async function pick(user: UserEvent, combo: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: combo }))
  const el = await waitFor(() => {
    const found = document.querySelector(`.ant-select-item-option[title="${option}"]`)
    if (!found) throw new Error('no option ' + option)
    return found
  })
  await user.click(el)
}

beforeEach(() => {
  urls = []
  setViewport(1440)
})

for (const width of [375, 1440]) {
  it(`hiện HS, lớp và "Tổ: Chưa có tổ" cho GV (${width}px)`, async () => {
    setViewport(width)
    server.use(...list([base, teacher]))
    const { container } = renderWithProviders(<ApprovalsTab />, { me: admin })
    expect(await screen.findByText('Lò Văn An')).toBeInTheDocument()
    expect(screen.getByText('10A1')).toBeInTheDocument()
    expect(screen.getByText('Tổ: Chưa có tổ')).toBeInTheDocument()
    expect(!!container.querySelector('.ant-table')).toBe(width >= 768)
  })
}

it('mặc định lọc PENDING; bộ lọc chỉ gửi khi bấm Tìm kiếm; đổi trang gửi page=2; Xuất Excel theo bộ lọc đã áp dụng', async () => {
  server.use(...list([base], 40))
  const { user } = renderWithProviders(<ApprovalsTab />, { me: admin })
  await screen.findByText('Lò Văn An')
  expect(urls[0]!.searchParams.get('status')).toBe('PENDING')
  expect(urls[0]!.searchParams.get('pageSize')).toBe('15')
  const n = urls.length
  await user.type(screen.getByLabelText('Họ tên / email'), 'an')
  await pick(user, 'Vai trò', 'Học sinh')
  expect(urls).toHaveLength(n)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => {
    const last = urls[urls.length - 1]!
    expect(last.searchParams.get('q')).toBe('an')
    expect(last.searchParams.get('role')).toBe('STUDENT')
  })
  await user.type(screen.getByLabelText('Họ tên / email'), 'xyz')
  const href = screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')!
  expect(href).toContain('/api/v1/approvals/users/export?')
  expect(href).toContain('q=an')
  expect(href).toContain('role=STUDENT')
  expect(href).not.toContain('xyz')
  await user.click(await screen.findByRole('button', { name: 'Trang 2' }))
  await waitFor(() => expect(urls[urls.length - 1]!.searchParams.get('page')).toBe('2'))
  expect(urls[urls.length - 1]!.searchParams.get('q')).toBe('an')
})

it('Duyệt gọi approve đúng 1 lần và dòng biến mất sau refetch', async () => {
  let approved = false
  let calls = 0
  server.use(
    http.get('*/api/v1/classes', () => HttpResponse.json(classes)),
    http.get('*/api/v1/approvals/users', () =>
      HttpResponse.json(
        approved ? { items: [teacher], total: 1 } : { items: [base, teacher], total: 2 }
      )
    ),
    http.post('*/api/v1/approvals/users/s1/approve', () => {
      calls++
      approved = true
      return HttpResponse.json({ ...base, status: 'ACTIVE' })
    })
  )
  const { user } = renderWithProviders(<ApprovalsTab />, { me: admin })
  await user.click(await rowOfAsync('Lò Văn An', 'Duyệt'))
  await waitFor(() => expect(screen.queryByText('Lò Văn An')).not.toBeInTheDocument())
  expect(calls).toBe(1)
})

async function rowOfAsync(name: string, button: string) {
  await screen.findByText(name)
  return rowOf(name).getByRole('button', { name: button })
}

it('Từ chối cần xác nhận Popconfirm rồi gọi reject', async () => {
  let calls = 0
  server.use(
    ...list([base]),
    http.post('*/api/v1/approvals/users/s1/reject', () => {
      calls++
      return HttpResponse.json({ ...base, status: 'REJECTED' })
    })
  )
  const { user } = renderWithProviders(<ApprovalsTab />, { me: admin })
  await user.click(await rowOfAsync('Lò Văn An', 'Từ chối'))
  expect(calls).toBe(0)
  expect(await screen.findByText('Từ chối tài khoản này?')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  await waitFor(() => expect(calls).toBe(1))
})

it('lỗi 403 hiện thông điệp máy chủ', async () => {
  server.use(
    ...list([base]),
    http.post('*/api/v1/approvals/users/s1/approve', () =>
      HttpResponse.json(
        { error: { code: 'forbidden', message: 'Bạn không có quyền duyệt' } },
        { status: 403 }
      )
    )
  )
  const { user } = renderWithProviders(<ApprovalsTab />, { me: admin })
  await user.click(await rowOfAsync('Lò Văn An', 'Duyệt'))
  expect(await screen.findByText('Bạn không có quyền duyệt')).toBeInTheDocument()
})

it('dòng REJECTED không có nút Từ chối và hiện số lần từ chối', async () => {
  server.use(...list([{ ...base, status: 'REJECTED', rejectCount: 3 }]))
  renderWithProviders(<ApprovalsTab />, { me: admin })
  expect(await screen.findByText('Từ chối lần 3')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Duyệt' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument()
})
