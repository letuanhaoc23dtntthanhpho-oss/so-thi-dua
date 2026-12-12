import { http, HttpResponse } from 'msw'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TimetableSlotDto } from '@sotd/shared'
import { SchoolTimetableEditor } from '../../src/pages/academics/timetable/SchoolTimetableEditor'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const WEEK = '2026-12-14'
const toan: TimetableSlotDto = {
  id: 's1',
  dayOfWeek: 2,
  session: 'MORNING',
  period: 1,
  subject: 'Toán',
  teacherId: 't1',
  teacherName: 'Nguyễn Văn Bình'
}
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
    http.get('*/api/v1/timetable/school', ({ request }) => {
      expect(new URL(request.url).searchParams.get('week')).toBe(WEEK)
      return HttpResponse.json({
        weekStart: WEEK,
        version: 'v1:1:1',
        classes: [
          { id: 'c1', name: '6A1', grade: 6, slots: [toan] },
          { id: 'c2', name: '6A2', grade: 6, slots: [] },
          { id: 'c3', name: '7A1', grade: 7, slots: [] }
        ]
      })
    }),
    http.put('*/api/v1/timetable/school', async ({ request }) => {
      puts.push(await request.json())
      return HttpResponse.json({
        weekStart: WEEK,
        version: 'v1:2:2',
        classes: [
          { id: 'c1', name: '6A1', grade: 6, slots: [toan] },
          { id: 'c2', name: '6A2', grade: 6, slots: [] },
          { id: 'c3', name: '7A1', grade: 7, slots: [] }
        ]
      })
    })
  )
})

async function setup() {
  const onDirtyChange = vi.fn()
  const r = renderWithProviders(
    <SchoolTimetableEditor week={WEEK} onDirtyChange={onDirtyChange} />,
    { me }
  )
  await screen.findByRole('grid', { name: 'Lưới sửa toàn trường' })
  return { ...r, onDirtyChange }
}
const cell = (label: string) => screen.getByRole('gridcell', { name: label })
const paste = (text: string) =>
  fireEvent.paste(screen.getByRole('grid'), { clipboardData: { getData: () => text } })
const saveBtn = () => screen.getByRole('button', { name: 'Lưu' })

it('tiêu đề như file mẫu: THỨ | TIẾT | tên lớp gộp 2 cột, Sáng | Chiều, Thứ gộp 5 hàng', async () => {
  await setup()
  const grid = screen.getByRole('grid')
  expect(within(grid).getByRole('columnheader', { name: 'THỨ' })).toHaveAttribute('rowspan', '2')
  expect(within(grid).getByRole('columnheader', { name: 'TIẾT' })).toHaveAttribute('rowspan', '2')
  const names = ['6A1', '6A2', '7A1']
  for (const n of names) {
    expect(within(grid).getByRole('columnheader', { name: n })).toHaveAttribute('colspan', '2')
  }
  const heads = within(grid).getAllByRole('columnheader')
  expect(heads.map((h) => h.textContent)).toEqual([
    'THỨ',
    'TIẾT',
    ...names,
    ...names.flatMap(() => ['Sáng', 'Chiều'])
  ])
  for (let d = 2; d <= 7; d++) {
    expect(within(grid).getByRole('cell', { name: `Thứ ${d}` })).toHaveAttribute('rowspan', '5')
  }
  expect(within(grid).getAllByRole('gridcell')).toHaveLength(30 * 6)
  expect(within(cell('6A1 Thứ 2 Sáng tiết 1')).getByText('Toán')).toBeInTheDocument()
  expect(within(cell('6A1 Thứ 2 Sáng tiết 1')).getByText('Nguyễn Văn Bình')).toBeInTheDocument()
  expect(screen.getByText('Chưa có thay đổi')).toBeInTheDocument()
  expect(saveBtn()).toBeDisabled()
})

it('gõ " - " rồi chọn giáo viên từ danh sách', async () => {
  const { user } = await setup()
  await user.click(cell('6A2 Thứ 3 Chiều tiết 5'))
  await user.keyboard('Lý - tran')
  const opt = await screen.findByText('Trần Thị Hoa (hoa@truong.vn)')
  expect(screen.queryByText('Nguyễn Văn Bình (binh@truong.vn)')).toBeNull()
  await user.click(opt)
  await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Nội dung ô' })).toBeNull())
  expect(cell('6A2 Thứ 3 Chiều tiết 5')).toHaveTextContent('LýTrần Thị Hoa')
  expect(screen.getByText('1 ô đã thay đổi')).toBeInTheDocument()
})

it('dán vùng từ Excel vào ô đang chọn', async () => {
  const { user } = await setup()
  await user.click(cell('6A2 Thứ 2 Sáng tiết 2'))
  paste('Văn\tSử\r\nTin\t')
  expect(cell('6A2 Thứ 2 Sáng tiết 2')).toHaveTextContent('Văn')
  expect(cell('6A2 Thứ 2 Chiều tiết 2')).toHaveTextContent('Sử')
  expect(cell('6A2 Thứ 2 Sáng tiết 3')).toHaveTextContent('Tin')
})

it('GV trùng tiết ở hai lớp: cả hai ô đỏ, tooltip, khóa Lưu', async () => {
  const { user } = await setup()
  await user.click(cell('6A2 Thứ 2 Sáng tiết 1'))
  paste('Lý - binh@truong.vn')
  const a = cell('6A1 Thứ 2 Sáng tiết 1')
  const b = cell('6A2 Thứ 2 Sáng tiết 1')
  // Lớp đã sửa (6A2) chặn lưu; lớp chưa đụng tới (6A1) chỉ cảnh báo
  expect(a).not.toHaveAttribute('aria-invalid')
  expect(b).toHaveAttribute('aria-invalid', 'true')
  expect(saveBtn()).toBeDisabled()
  expect(screen.getByText('Còn 1 ô lỗi — sửa trước khi lưu.')).toBeInTheDocument()
  expect(screen.getByText('1 ô cảnh báo ở lớp chưa sửa (không chặn lưu).')).toBeInTheDocument()
  await user.hover(within(b).getByText('Lý'))
  expect(
    await screen.findByText('Thầy/cô Nguyễn Văn Bình đã có tiết ở lớp 6A1')
  ).toBeInTheDocument()
  // sửa lại ⇒ hết lỗi
  await user.click(b)
  await user.keyboard('{Delete}')
  expect(screen.queryByText(/ô lỗi/)).toBeNull()
  expect(screen.queryByText(/ô cảnh báo/)).toBeNull()
})

it('ô sai cú pháp: đỏ và khóa Lưu', async () => {
  const { user } = await setup()
  await user.click(cell('7A1 Thứ 4 Sáng tiết 1'))
  paste('Sử - Lê Văn Tám')
  expect(cell('7A1 Thứ 4 Sáng tiết 1')).toHaveAttribute('aria-invalid', 'true')
  expect(saveBtn()).toBeDisabled()
})

it('Lưu chỉ gửi các lớp đã đổi cùng baseVersion; làm mới và hết "đã thay đổi"', async () => {
  const { user, onDirtyChange } = await setup()
  await user.click(cell('7A1 Thứ 7 Chiều tiết 5'))
  paste('Tin - tran thi hoa')
  expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  await user.click(saveBtn())
  await waitFor(() => expect(puts).toHaveLength(1))
  expect(puts[0]).toEqual({
    week: WEEK,
    baseVersion: 'v1:1:1',
    classes: [
      {
        classId: 'c3',
        slots: [{ dayOfWeek: 7, session: 'AFTERNOON', period: 5, subject: 'Tin', teacherId: 't2' }]
      }
    ]
  })
  expect(await screen.findByText('Đã lưu lịch 1 lớp')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByText('Chưa có thay đổi')).toBeInTheDocument())
  await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false))
})

it('Hoàn tác thay đổi trả lưới về lịch đã lưu', async () => {
  const { user } = await setup()
  await user.click(cell('6A1 Thứ 2 Sáng tiết 1'))
  await user.keyboard('{Delete}')
  expect(screen.getByText('1 ô đã thay đổi')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hoàn tác thay đổi' }))
  expect(within(cell('6A1 Thứ 2 Sáng tiết 1')).getByText('Toán')).toBeInTheDocument()
  expect(screen.getByText('Chưa có thay đổi')).toBeInTheDocument()
})

it('409: báo lịch đã bị sửa, nút Tải lại nạp lại lịch', async () => {
  server.use(
    http.put('*/api/v1/timetable/school', () =>
      HttpResponse.json(
        {
          error: { code: 'timetable_conflict', message: 'Lịch đã bị người khác sửa, hãy tải lại' }
        },
        { status: 409 }
      )
    )
  )
  const { user } = await setup()
  await user.click(cell('7A1 Thứ 7 Chiều tiết 5'))
  paste('Tin')
  await user.click(saveBtn())
  expect(await screen.findAllByText('Lịch đã bị người khác sửa, hãy tải lại')).not.toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Tải lại' }))
  await waitFor(() => expect(screen.getByText('Chưa có thay đổi')).toBeInTheDocument())
  expect(cell('7A1 Thứ 7 Chiều tiết 5')).toHaveTextContent('')
})

it('400 teacher_clash từ máy chủ: tô đỏ ô liên quan', async () => {
  server.use(
    http.put('*/api/v1/timetable/school', () =>
      HttpResponse.json(
        {
          error: {
            code: 'teacher_clash',
            message: 'Giáo viên trùng tiết',
            details: [
              {
                teacherId: 't1',
                dayOfWeek: 2,
                session: 'MORNING',
                period: 1,
                classIds: ['c1', 'c3']
              }
            ]
          }
        },
        { status: 400 }
      )
    )
  )
  const { user } = await setup()
  await user.click(cell('7A1 Thứ 7 Chiều tiết 5'))
  paste('Tin')
  await user.click(saveBtn())
  await waitFor(() => expect(cell('7A1 Thứ 2 Sáng tiết 1')).toHaveAttribute('aria-invalid', 'true'))
  expect(cell('7A1 Thứ 2 Sáng tiết 1')).toHaveAttribute('aria-invalid', 'true')
})

it('Enter khi chưa chọn gợi ý: giữ nguyên chữ đã gõ, không tự chọn GV đầu danh sách', async () => {
  const { user } = await setup()
  await user.click(cell('6A2 Thứ 3 Chiều tiết 5'))
  await user.keyboard('Lý - tr')
  await screen.findByText('Trần Thị Hoa (hoa@truong.vn)')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Nội dung ô' })).toBeNull())
  expect(cell('6A2 Thứ 3 Chiều tiết 5')).toHaveAttribute('aria-invalid', 'true')
  expect(cell('6A2 Thứ 3 Chiều tiết 5')).toHaveTextContent('Lý - tr')
})

it('lớp bị xóa lúc đang sửa: 404 nêu tên lớp và cho tải lại', async () => {
  server.use(
    http.put('*/api/v1/timetable/school', () =>
      HttpResponse.json(
        { error: { code: 'not_found', message: 'Không tìm thấy lớp', details: { classId: 'c3' } } },
        { status: 404 }
      )
    )
  )
  const { user } = await setup()
  await user.click(cell('6A2 Thứ 7 Chiều tiết 5'))
  paste('Tin')
  await user.click(saveBtn())
  expect(await screen.findByText(/Lớp 7A1 đã bị xóa/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Tải lại' })).toBeInTheDocument()
})
