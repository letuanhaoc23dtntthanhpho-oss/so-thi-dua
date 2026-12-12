import { http, HttpResponse } from 'msw'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TimetableSlotDto } from '@sotd/shared'
import { TimetableGridEditor } from '../../src/pages/academics/timetable/TimetableGridEditor'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const WEEK = '2026-12-07'
const slots: TimetableSlotDto[] = [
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
// Lớp 10A2 đã xếp GV Bình vào Thứ 4 Sáng tiết 1 (để thử trùng tiết).
const otherSlots: TimetableSlotDto[] = [
  {
    id: 'o1',
    dayOfWeek: 4,
    session: 'MORNING',
    period: 1,
    subject: 'Lý',
    teacherId: 't1',
    teacherName: 'Nguyễn Văn Bình'
  }
]
const me = makeMe({ user: { role: 'VICE_PRINCIPAL', classId: null, className: null } })

let puts: unknown[] = []
let schoolGets = 0
beforeEach(() => {
  puts = []
  schoolGets = 0
  setViewport(1440)
  server.use(
    http.get('*/api/v1/timetable/teachers', () =>
      HttpResponse.json([
        { id: 't1', fullName: 'Nguyễn Văn Bình', email: 'binh@truong.vn' },
        { id: 't2', fullName: 'Trần Thị Hoa', email: 'hoa@truong.vn' }
      ])
    ),
    http.get('*/api/v1/timetable/school', () => {
      schoolGets++
      return HttpResponse.json({
        weekStart: WEEK,
        version: 'v1:1:1',
        classes: [
          { id: 'c1', name: '10A1', grade: 10, slots },
          { id: 'c2', name: '10A2', grade: 10, slots: otherSlots }
        ]
      })
    }),
    http.get('*/api/v1/timetable', () =>
      HttpResponse.json({
        classId: 'c1',
        className: '10A1',
        weekStart: WEEK,
        version: 'v1:1:1',
        slots
      })
    ),
    http.put('*/api/v1/timetable/classes/c1', async ({ request }) => {
      puts.push(await request.json())
      return HttpResponse.json({
        classId: 'c1',
        className: '10A1',
        weekStart: WEEK,
        version: 'v1:2:2',
        slots: []
      })
    })
  )
})

async function setup() {
  const onDirtyChange = vi.fn()
  const r = renderWithProviders(
    <TimetableGridEditor classId="c1" className="10A1" week={WEEK} onDirtyChange={onDirtyChange} />,
    { me }
  )
  await screen.findByRole('grid', { name: 'Lưới sửa lịch' })
  return { ...r, onDirtyChange }
}
const cell = (label: string) => screen.getByRole('gridcell', { name: label })
const paste = (text: string) =>
  fireEvent.paste(screen.getByRole('grid'), { clipboardData: { getData: () => text } })
const saveBtn = () => screen.getByRole('button', { name: 'Lưu' })

it('hiện ô sẵn có', async () => {
  await setup()
  expect(within(cell('Thứ 2 Sáng tiết 1')).getByText('Toán')).toBeInTheDocument()
  expect(within(cell('Thứ 2 Sáng tiết 1')).getByText('Nguyễn Văn Bình')).toBeInTheDocument()
  expect(within(cell('Thứ 3 Sáng tiết 2')).getByText('Sinh')).toBeInTheDocument()
  expect(screen.getByRole('gridcell', { name: 'Thứ 7 Chiều tiết 5' })).toBeInTheDocument()
})

it('dán vùng ô từ bảng tính', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 4 Sáng tiết 2'))
  paste('Văn - tran thi hoa\tSử\r\nTin - HOA@truong.vn\t\r\n')
  expect(cell('Thứ 4 Sáng tiết 2')).toHaveTextContent('VănTrần Thị Hoa')
  expect(cell('Thứ 5 Sáng tiết 2')).toHaveTextContent('Sử')
  expect(cell('Thứ 4 Sáng tiết 3')).toHaveTextContent('TinTrần Thị Hoa')
  expect(screen.queryByText(/Bỏ qua/)).toBeNull()
})

it('dán sát mép: báo số ô bị bỏ qua', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 7 Chiều tiết 5'))
  paste('A\tB\nC')
  expect(cell('Thứ 7 Chiều tiết 5')).toHaveTextContent('A')
  expect(await screen.findByText('Bỏ qua 2 ô nằm ngoài lưới')).toBeInTheDocument()
})

it('ô lỗi khóa Lưu cho tới khi sửa', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 6 Sáng tiết 1'))
  paste('Sử - Lê Văn Tám')
  expect(cell('Thứ 6 Sáng tiết 1')).toHaveTextContent('Không tìm thấy giáo viên "Lê Văn Tám"')
  expect(cell('Thứ 6 Sáng tiết 1')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByText('Còn 1 ô lỗi — sửa trước khi lưu.')).toBeInTheDocument()
  expect(saveBtn()).toBeDisabled()
  await user.keyboard('{Enter}')
  const input = screen.getByRole('combobox', { name: 'Nội dung ô' })
  await user.clear(input)
  await user.type(input, 'Sử{Enter}')
  expect(screen.queryByText(/ô lỗi/)).toBeNull()
  expect(saveBtn()).toBeEnabled()
})

it('Delete xóa ô; gõ ký tự mở ô sửa; Escape bỏ', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 3 Sáng tiết 2'))
  await user.keyboard('{Delete}')
  expect(cell('Thứ 3 Sáng tiết 2')).toHaveTextContent('')
  await user.click(cell('Thứ 6 Sáng tiết 3'))
  await user.keyboard('x')
  expect(screen.getByRole('combobox', { name: 'Nội dung ô' })).toHaveValue('x')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('combobox', { name: 'Nội dung ô' })).toBeNull()
  expect(cell('Thứ 6 Sáng tiết 3')).toHaveTextContent('')
})

it('gõ " - " hiện danh sách giáo viên (bỏ dấu), chọn ⇒ ô thành "Môn - Họ tên"', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 5 Sáng tiết 1'))
  await user.keyboard('Văn')
  const input = screen.getByRole('combobox', { name: 'Nội dung ô' })
  expect(screen.queryByText(/hoa@truong\.vn/)).toBeNull()
  await user.type(input, ' - hoa')
  const opt = await screen.findByText('Trần Thị Hoa (hoa@truong.vn)')
  expect(screen.queryByText('Nguyễn Văn Bình (binh@truong.vn)')).toBeNull()
  await user.click(opt)
  await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Nội dung ô' })).toBeNull())
  expect(cell('Thứ 5 Sáng tiết 1')).toHaveTextContent('VănTrần Thị Hoa')
})

it('Lưu gửi week, baseVersion và cả lưới theo thứ tự; lưu xong làm mới dữ liệu toàn trường', async () => {
  const { user, onDirtyChange } = await setup()
  const before = schoolGets
  await user.click(cell('Thứ 4 Sáng tiết 2'))
  paste('Văn - tran thi hoa')
  await user.click(cell('Thứ 3 Sáng tiết 2'))
  await user.keyboard('{Delete}')
  expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  await user.click(saveBtn())
  await waitFor(() => expect(puts).toHaveLength(1))
  expect(puts[0]).toEqual({
    week: WEEK,
    baseVersion: 'v1:1:1',
    slots: [
      { dayOfWeek: 2, session: 'MORNING', period: 1, subject: 'Toán', teacherId: 't1' },
      { dayOfWeek: 4, session: 'MORNING', period: 2, subject: 'Văn', teacherId: 't2' }
    ]
  })
  expect(await screen.findByText('Đã lưu lịch lớp 10A1')).toBeInTheDocument()
  await waitFor(() => expect(schoolGets).toBeGreaterThan(before))
  await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false))
})

it('lỗi API giữ nguyên lưới', async () => {
  server.use(
    http.put('*/api/v1/timetable/classes/c1', () =>
      HttpResponse.json(
        { error: { code: 'invalid_teacher', message: 'Giáo viên không hợp lệ' } },
        { status: 400 }
      )
    )
  )
  const { user } = await setup()
  await user.click(cell('Thứ 3 Sáng tiết 2'))
  await user.keyboard('{Delete}')
  await user.click(saveBtn())
  expect(await screen.findByText('Giáo viên không hợp lệ')).toBeInTheDocument()
  expect(cell('Thứ 2 Sáng tiết 1')).toHaveTextContent('Toán')
})

it('trùng tiết với lớp khác cùng tuần: ô đỏ, khóa Lưu', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 4 Sáng tiết 1'))
  paste('Văn - binh@truong.vn')
  expect(cell('Thứ 4 Sáng tiết 1')).toHaveAttribute('aria-invalid', 'true')
  expect(cell('Thứ 4 Sáng tiết 1')).toHaveTextContent(
    'Thầy/cô Nguyễn Văn Bình đã có tiết ở lớp 10A2'
  )
  expect(saveBtn()).toBeDisabled()
})

it('409: báo lịch đã bị sửa và có nút Tải lại', async () => {
  server.use(
    http.put('*/api/v1/timetable/classes/c1', () =>
      HttpResponse.json(
        {
          error: { code: 'timetable_conflict', message: 'Lịch đã bị người khác sửa, hãy tải lại' }
        },
        { status: 409 }
      )
    )
  )
  const { user } = await setup()
  await user.click(cell('Thứ 3 Sáng tiết 2'))
  await user.keyboard('{Delete}')
  await user.click(saveBtn())
  expect(await screen.findAllByText('Lịch đã bị người khác sửa, hãy tải lại')).not.toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Tải lại' }))
  await waitFor(() =>
    expect(within(cell('Thứ 3 Sáng tiết 2')).getByText('Sinh')).toBeInTheDocument()
  )
  expect(screen.queryByRole('button', { name: 'Tải lại' })).toBeNull()
})

it('Hoàn tác thay đổi trả lưới về lịch đã lưu', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 3 Sáng tiết 2'))
  await user.keyboard('{Delete}')
  expect(cell('Thứ 3 Sáng tiết 2')).toHaveTextContent('')
  await user.click(screen.getByRole('button', { name: 'Hoàn tác thay đổi' }))
  expect(within(cell('Thứ 3 Sáng tiết 2')).getByText('Sinh')).toBeInTheDocument()
})

it('ô Buổi Sáng gộp rowSpan=5; ô đang sửa phủ kín ô', async () => {
  const { user } = await setup()
  const morning = screen.getByRole('cell', { name: 'Sáng' })
  expect(morning).toHaveAttribute('rowspan', '5')
  await user.click(cell('Thứ 6 Sáng tiết 3'))
  await user.keyboard('x')
  const input = screen.getByRole('combobox', { name: 'Nội dung ô' })
  expect(input).toHaveStyle({ position: 'absolute', width: '100%', height: '100%' })
  expect(cell('Thứ 6 Sáng tiết 3')).toHaveStyle({ position: 'relative' })
})
