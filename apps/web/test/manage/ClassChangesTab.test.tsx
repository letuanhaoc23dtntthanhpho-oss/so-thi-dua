import { http, HttpResponse } from 'msw'
import { configure, screen, waitFor } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import type { ClassChangeDto } from '@sotd/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { ClassChangesTab } from '../../src/pages/manage/ClassChangesTab'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 8000 })

const item: ClassChangeDto = {
  id: 'r1',
  student: { id: 's1', fullName: 'Lò Văn An', email: 'an@truong.vn' },
  fromClass: { id: 'c1', name: '10A1' },
  toClass: { id: 'c2', name: '10A2' },
  status: 'PENDING',
  createdAt: '2026-12-09T01:00:00Z',
  decidedAt: null
}
const me = makeMe({ user: { role: 'ADMIN' } })
const classes = [
  {
    id: 'c1',
    name: '10A1',
    deletedAt: null,
    homeroomTeacher: null,
    monitor: null,
    studentCount: 3
  },
  { id: 'c2', name: '10A2', deletedAt: null, homeroomTeacher: null, monitor: null, studentCount: 3 }
]
let urls: URL[] = []
const list = (total = 1) => [
  http.get('*/api/v1/approvals/class-changes', ({ request }) => {
    urls.push(new URL(request.url))
    return HttpResponse.json({ items: [item], total })
  }),
  http.get('*/api/v1/classes', () => HttpResponse.json(classes))
]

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

it('hiện cột Học sinh, Lớp hiện tại, Lớp xin chuyển và Duyệt gọi approve', async () => {
  let calls = 0
  server.use(
    ...list(),
    http.post('*/api/v1/approvals/class-changes/r1/approve', () => {
      calls++
      return HttpResponse.json({ ...item, status: 'APPROVED' })
    })
  )
  const { user } = renderWithProviders(<ClassChangesTab />, { me })
  expect(await screen.findByText('Lò Văn An')).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'Lớp hiện tại' })).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'Lớp xin chuyển' })).toBeInTheDocument()
  expect(screen.getByText('10A1')).toBeInTheDocument()
  expect(screen.getByText('10A2')).toBeInTheDocument()
  expect(urls[0]!.searchParams.get('status')).toBe('PENDING')
  await user.click(screen.getByRole('button', { name: 'Duyệt' }))
  await waitFor(() => expect(calls).toBe(1))
})

it('bộ lọc chỉ gửi khi Tìm kiếm; đổi trang page=2; Xuất Excel theo bộ lọc đã áp dụng', async () => {
  server.use(...list(40))
  const { user } = renderWithProviders(<ClassChangesTab />, { me })
  await screen.findByText('Lò Văn An')
  const n = urls.length
  await pick(user, 'Lớp xin chuyển', '10A2')
  await user.type(screen.getByLabelText('Học sinh'), 'An')
  expect(urls).toHaveLength(n)
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  await waitFor(() => {
    const last = urls[urls.length - 1]!
    expect(last.searchParams.get('toClassId')).toBe('c2')
    expect(last.searchParams.get('q')).toBe('An')
  })
  await user.type(screen.getByLabelText('Học sinh'), 'zzz')
  const href = screen.getByRole('link', { name: /Xuất Excel/ }).getAttribute('href')!
  expect(href).toContain('/api/v1/approvals/class-changes/export?')
  expect(href).toContain('toClassId=c2')
  expect(href).not.toContain('zzz')
  await user.click(await screen.findByRole('button', { name: 'Trang 2' }))
  await waitFor(() => expect(urls[urls.length - 1]!.searchParams.get('page')).toBe('2'))
})

it('lỗi 409 already_decided hiện thông điệp (màn hẹp = thẻ)', async () => {
  setViewport(375)
  server.use(
    ...list(),
    http.post('*/api/v1/approvals/class-changes/r1/reject', () =>
      HttpResponse.json(
        { error: { code: 'already_decided', message: 'Yêu cầu đã được xử lý' } },
        { status: 409 }
      )
    )
  )
  const { user, container } = renderWithProviders(<ClassChangesTab />, { me })
  await user.click(await screen.findByRole('button', { name: 'Từ chối' }))
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  expect(await screen.findByText('Yêu cầu đã được xử lý')).toBeInTheDocument()
  expect(container.querySelector('.ant-table')).toBeNull()
})

it('yêu cầu đã duyệt không còn nút Duyệt/Từ chối', async () => {
  server.use(
    http.get('*/api/v1/approvals/class-changes', () =>
      HttpResponse.json({ items: [{ ...item, status: 'APPROVED' }], total: 1 })
    ),
    http.get('*/api/v1/classes', () => HttpResponse.json(classes))
  )
  renderWithProviders(<ClassChangesTab />, { me })
  expect(await screen.findByText('Đã duyệt')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Duyệt' })).toBeNull()
})
