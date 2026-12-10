import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TimetableTab } from '../../src/pages/academics/timetable/TimetableTab'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const slots = [
  {
    id: 's1',
    dayOfWeek: 2,
    session: 'MORNING',
    period: 1,
    subject: 'Toán',
    teacherId: 't1',
    teacherName: 'Nguyễn Văn Bình'
  },
  {
    id: 's2',
    dayOfWeek: 3,
    session: 'MORNING',
    period: 2,
    subject: 'Sinh',
    teacherId: null,
    teacherName: null
  }
]

let timetableUrls: URL[] = []
let teachersCalls = 0
beforeEach(() => {
  timetableUrls = []
  teachersCalls = 0
  setViewport(1440)
  server.use(
    http.get('*/api/v1/timetable/teachers', () => {
      teachersCalls++
      return HttpResponse.json([])
    }),
    http.get('*/api/v1/timetable', ({ request }) => {
      const url = new URL(request.url)
      timetableUrls.push(url)
      const id = url.searchParams.get('classId') ?? 'c1'
      return HttpResponse.json({
        classId: id,
        className: id === 'c2' ? '10A2' : '10A1',
        slots
      })
    }),
    http.get('*/api/v1/classes', () =>
      HttpResponse.json([
        {
          id: 'c1',
          name: '10A1',
          deletedAt: null,
          homeroomTeacher: null,
          monitor: null,
          studentCount: 1
        },
        {
          id: 'c2',
          name: '10A2',
          deletedAt: null,
          homeroomTeacher: null,
          monitor: null,
          studentCount: 1
        }
      ])
    )
  )
})
afterEach(() => vi.useRealTimers())

it('HS desktop: không gửi classId, chỉ xem', async () => {
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  expect(await screen.findByText('Lịch lớp 10A1')).toBeInTheDocument()
  expect(await screen.findByText('Nguyễn Văn Bình')).toBeInTheDocument()
  expect(
    within(screen.getByRole('table', { name: 'Lịch lớp' })).getByText('Toán')
  ).toBeInTheDocument()
  expect(screen.queryByLabelText('Chú giải màu môn')).toBeNull()
  expect(timetableUrls[0]?.searchParams.has('classId')).toBe(false)
  expect(screen.queryByRole('button', { name: 'Sửa lịch' })).toBeNull()
  expect(screen.queryByRole('grid', { name: 'Lưới sửa lịch' })).toBeNull()
  expect(teachersCalls).toBe(0)
})

it('HS điện thoại: mặc định thứ hôm nay, đổi thứ', async () => {
  setViewport(390)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-08T03:00:00Z'))
  const { user } = renderWithProviders(<TimetableTab />, { me: makeMe() })
  expect(await screen.findByText('Sáng · Tiết 2: Sinh')).toBeInTheDocument()
  await user.click(screen.getByText('Thứ 2'))
  expect(screen.getByText('Sáng · Tiết 1: Toán — Nguyễn Văn Bình')).toBeInTheDocument()
})

it('GVCN: mở lớp chủ nhiệm, đổi lớp, không có Sửa lịch', async () => {
  const me = makeMe({
    user: { role: 'TEACHER', classId: null, className: null },
    homeroomClasses: [{ id: 'c2', name: '10A2' }]
  })
  const { user } = renderWithProviders(<TimetableTab />, { me })
  await waitFor(() => expect(timetableUrls[0]?.searchParams.get('classId')).toBe('c2'))
  await screen.findByText('Nguyễn Văn Bình')
  await user.click(screen.getByRole('combobox', { name: 'Chọn lớp' }))
  const opt = await waitFor(() => {
    const el = document.querySelector('.ant-select-item-option[title="10A1"]')
    if (!el) throw new Error('no option')
    return el
  })
  await user.click(opt)
  await waitFor(() => expect(timetableUrls.at(-1)?.searchParams.get('classId')).toBe('c1'))
  expect(screen.queryByRole('button', { name: 'Sửa lịch' })).toBeNull()
})

it('Quản lý: Sửa lịch mở lưới ở desktop; điện thoại chỉ có lời nhắn', async () => {
  const me = makeMe({ user: { role: 'VICE_PRINCIPAL', classId: null, className: null } })
  server.use(http.get('*/api/v1/timetable/teachers', () => HttpResponse.json([])))
  const first = renderWithProviders(<TimetableTab />, { me })
  const user = first.user
  await user.click(await screen.findByRole('button', { name: 'Sửa lịch' }))
  expect(await screen.findByRole('grid', { name: 'Lưới sửa lịch' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Chọn lớp' })).toBeDisabled()
  first.unmount()

  setViewport(390)
  renderWithProviders(<TimetableTab />, { me })
  expect(
    await screen.findByText('Mở trên máy tính hoặc máy tính bảng để sửa lịch.')
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Sửa lịch' })).toBeNull()
})

it('bảng xem: ô Buổi Sáng gộp rowSpan=5', async () => {
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  await screen.findByText('Nguyễn Văn Bình')
  expect(screen.getByRole('cell', { name: 'Sáng' })).toHaveAttribute('rowspan', '5')
})
