import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TimetableTab } from '../../src/pages/academics/timetable/TimetableTab'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { dayMonth, timetableWeeks } from '../../src/pages/academics/timetable/week'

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
        weekStart: url.searchParams.get('week'),
        version: 'v1:0:0',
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

it('mọi người: chọn Tuần này / Tuần sau gửi tham số week', async () => {
  const w = timetableWeeks()
  const { user } = renderWithProviders(<TimetableTab />, { me: makeMe() })
  await screen.findByText('Nguyễn Văn Bình')
  expect(timetableUrls[0]?.searchParams.get('week')).toBe(w.current)
  expect(screen.getByText(`Tuần này (${dayMonth(w.current)})`)).toBeInTheDocument()
  await user.click(screen.getByText(`Tuần sau (${dayMonth(w.next)})`))
  await waitFor(() => expect(timetableUrls.at(-1)?.searchParams.get('week')).toBe(w.next))
})

it('HS điện thoại: có nút chọn tuần', async () => {
  setViewport(390)
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  expect(await screen.findByText(/^Tuần sau \(/)).toBeInTheDocument()
})

it('Quản lý desktop: có 2 tab sửa; điện thoại chỉ có lời nhắn', async () => {
  const me = makeMe({ user: { role: 'VICE_PRINCIPAL', classId: null, className: null } })
  server.use(
    http.get('*/api/v1/timetable/school', () =>
      HttpResponse.json({ weekStart: timetableWeeks().current, version: 'v1:0:0', classes: [] })
    )
  )
  const first = renderWithProviders(<TimetableTab />, { me })
  const user = first.user
  await user.click(await screen.findByText('Sửa toàn trường'))
  expect(await screen.findByText('Chưa có lớp nào')).toBeInTheDocument()
  await user.click(screen.getByText('Sửa từng lớp'))
  expect(await screen.findByRole('grid', { name: 'Lưới sửa lịch' })).toBeInTheDocument()
  first.unmount()

  setViewport(390)
  renderWithProviders(<TimetableTab />, { me })
  expect(
    await screen.findByText('Mở trên máy tính hoặc máy tính bảng để sửa lịch.')
  ).toBeInTheDocument()
  expect(screen.queryByText('Sửa toàn trường')).toBeNull()
})

it('HS không thấy tab sửa', async () => {
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  await screen.findByText('Nguyễn Văn Bình')
  expect(screen.queryByText('Sửa toàn trường')).toBeNull()
})

it('bảng xem: ô Buổi Sáng gộp rowSpan=5', async () => {
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  await screen.findByText('Nguyễn Văn Bình')
  expect(screen.getByRole('cell', { name: 'Sáng' })).toHaveAttribute('rowspan', '5')
})

it('Quản lý: còn thay đổi chưa lưu ⇒ hỏi trước khi đổi tuần', async () => {
  const w = timetableWeeks()
  const me = makeMe({ user: { role: 'VICE_PRINCIPAL', classId: null, className: null } })
  server.use(
    http.get('*/api/v1/timetable/school', () =>
      HttpResponse.json({ weekStart: w.current, version: 'v1:0:0', classes: [] })
    )
  )
  const { user } = renderWithProviders(<TimetableTab />, { me })
  await user.click(await screen.findByText('Sửa từng lớp'))
  await user.click(await screen.findByRole('gridcell', { name: 'Thứ 2 Sáng tiết 1' }))
  await user.keyboard('{Delete}')
  await user.keyboard('x')
  await user.keyboard('{Enter}')
  await user.click(screen.getByText(`Tuần sau (${dayMonth(w.next)})`))
  expect(await screen.findByText('Chuyển đi sẽ mất các thay đổi chưa lưu.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }))
  expect(screen.getByRole('grid', { name: 'Lưới sửa lịch' })).toBeInTheDocument()
})

it('400 invalid_week: về tuần hiện tại và tải lại', async () => {
  const w = timetableWeeks()
  let calls = 0
  server.use(
    http.get('*/api/v1/timetable', ({ request }) => {
      calls++
      timetableUrls.push(new URL(request.url))
      if (calls === 1) {
        return HttpResponse.json(
          { error: { code: 'invalid_week', message: 'Chỉ xem/sửa được tuần này và tuần sau' } },
          { status: 400 }
        )
      }
      return HttpResponse.json({
        classId: 'c1',
        className: '10A1',
        weekStart: w.current,
        version: 'v2:0:0',
        slots
      })
    })
  )
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  expect(await screen.findByText('Nguyễn Văn Bình')).toBeInTheDocument()
  expect(timetableUrls.at(-1)?.searchParams.get('week')).toBe(w.current)
})

it('đường phân cách đậm nằm ở hàng đầu buổi Chiều, không nằm ở hàng khác', async () => {
  renderWithProviders(<TimetableTab />, { me: makeMe() })
  const table = await screen.findByRole('table', { name: 'Lịch lớp' })
  const rows = within(table).getAllByRole('row').slice(1)
  const divided = rows.map((r) =>
    within(r)
      .getAllByRole('cell')
      .every((c) => c.style.borderTopWidth === '3px')
  )
  expect(divided).toEqual(rows.map((_, i) => i === 5))
})
