import { http, HttpResponse } from 'msw'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TimetableSlotDto } from '@sotd/shared'
import { TimetableGridEditor } from '../../src/pages/academics/timetable/TimetableGridEditor'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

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
const me = makeMe({ user: { role: 'VICE_PRINCIPAL', classId: null, className: null } })

let puts: unknown[] = []
beforeEach(() => {
  puts = []
  setViewport(1440)
  server.use(
    http.get('*/api/v1/timetable/teachers', () =>
      HttpResponse.json([
        { id: 't1', fullName: 'Nguyễn Văn Bình', email: 'binh@truong.vn' },
        { id: 't2', fullName: 'Trần Thị Hoa', email: 'hoa@truong.vn' }
      ])
    ),
    http.put('*/api/v1/timetable/classes/c1', async ({ request }) => {
      puts.push(await request.json())
      return HttpResponse.json({ classId: 'c1', className: '10A1', slots: [] })
    })
  )
})

async function setup() {
  const onDone = vi.fn()
  const r = renderWithProviders(
    <TimetableGridEditor classId="c1" className="10A1" slots={slots} onDone={onDone} />,
    { me }
  )
  await screen.findByRole('grid', { name: 'Lưới sửa lịch' })
  return { ...r, onDone }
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
})

it('dán vùng ô từ bảng tính', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 4 Sáng tiết 1'))
  paste('Văn - tran thi hoa\tSử\r\nTin - HOA@truong.vn\t\r\n')
  expect(cell('Thứ 4 Sáng tiết 1')).toHaveTextContent('VănTrần Thị Hoa')
  expect(cell('Thứ 5 Sáng tiết 1')).toHaveTextContent('Sử')
  expect(cell('Thứ 4 Sáng tiết 2')).toHaveTextContent('TinTrần Thị Hoa')
  expect(cell('Thứ 5 Sáng tiết 2')).toHaveTextContent('')
  expect(screen.queryByText(/Bỏ qua/)).toBeNull()
})

it('dán sát mép: báo số ô bị bỏ qua', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 7 Chiều tiết 4'))
  paste('A\tB\nC')
  expect(cell('Thứ 7 Chiều tiết 4')).toHaveTextContent('A')
  expect(await screen.findByText('Bỏ qua 2 ô nằm ngoài lưới')).toBeInTheDocument()
})

it('ô lỗi khóa Lưu cho tới khi sửa', async () => {
  const { user } = await setup()
  await user.click(cell('Thứ 6 Sáng tiết 1'))
  paste('Sử - Lê Văn Tám')
  expect(cell('Thứ 6 Sáng tiết 1')).toHaveTextContent('Không tìm thấy giáo viên "Lê Văn Tám"')
  expect(screen.getByText('Còn 1 ô lỗi — sửa trước khi lưu.')).toBeInTheDocument()
  expect(saveBtn()).toBeDisabled()
  await user.keyboard('{Enter}')
  const input = screen.getByRole('textbox', { name: 'Nội dung ô' })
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
  expect(screen.getByRole('textbox', { name: 'Nội dung ô' })).toHaveValue('x')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('textbox', { name: 'Nội dung ô' })).toBeNull()
  expect(cell('Thứ 6 Sáng tiết 3')).toHaveTextContent('')
})

it('Lưu gửi cả lưới theo thứ tự và gọi onDone', async () => {
  const { user, onDone } = await setup()
  await user.click(cell('Thứ 4 Sáng tiết 1'))
  paste('Văn - tran thi hoa')
  await user.click(cell('Thứ 3 Sáng tiết 2'))
  await user.keyboard('{Delete}')
  await user.click(saveBtn())
  await waitFor(() => expect(onDone).toHaveBeenCalled())
  expect(puts).toEqual([
    {
      slots: [
        { dayOfWeek: 2, session: 'MORNING', period: 1, subject: 'Toán', teacherId: 't1' },
        { dayOfWeek: 4, session: 'MORNING', period: 1, subject: 'Văn', teacherId: 't2' }
      ]
    }
  ])
  expect(await screen.findByText('Đã lưu lịch lớp 10A1')).toBeInTheDocument()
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
  const { user, onDone } = await setup()
  await user.click(saveBtn())
  expect(await screen.findByText('Giáo viên không hợp lệ')).toBeInTheDocument()
  expect(onDone).not.toHaveBeenCalled()
  expect(cell('Thứ 2 Sáng tiết 1')).toHaveTextContent('Toán')
})

it('Hủy: hỏi xác nhận khi đã sửa, không hỏi khi chưa sửa', async () => {
  const a = await setup()
  await a.user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(a.onDone).toHaveBeenCalledTimes(1)
  a.unmount()

  const b = await setup()
  await b.user.click(cell('Thứ 3 Sáng tiết 2'))
  await b.user.keyboard('{Delete}')
  await b.user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(await screen.findByText('Bỏ các thay đổi chưa lưu?')).toBeInTheDocument()
  expect(b.onDone).not.toHaveBeenCalled()
  await b.user.click(screen.getByRole('button', { name: 'Bỏ thay đổi' }))
  expect(b.onDone).toHaveBeenCalledTimes(1)
})

it('ô Buổi Sáng gộp rowSpan=5; ô đang sửa phủ kín ô', async () => {
  const { user } = await setup()
  const morning = screen.getByRole('cell', { name: 'Sáng' })
  expect(morning).toHaveAttribute('rowspan', '5')
  expect(screen.getAllByRole('cell', { name: 'Sáng' })).toHaveLength(1)
  await user.click(cell('Thứ 6 Sáng tiết 3'))
  await user.keyboard('x')
  const input = screen.getByRole('textbox', { name: 'Nội dung ô' })
  expect(input).toHaveStyle({ position: 'absolute', width: '100%', height: '100%' })
  expect(cell('Thứ 6 Sáng tiết 3')).toHaveStyle({ position: 'relative' })
})
