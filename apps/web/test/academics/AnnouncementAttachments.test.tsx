import { http, HttpResponse } from 'msw'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AnnouncementDto } from '@sotd/shared'
import { AnnouncementsTab } from '../../src/pages/academics/announcements/AnnouncementsTab'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const pdf = vi.hoisted(() => ({ getDocument: vi.fn() }))
vi.mock('../../src/pages/academics/announcements/pdfjs', () => ({
  loadPdfjs: () => Promise.resolve({ getDocument: pdf.getDocument }),
  pdfOptions: (url: string) => ({ url })
}))

const FILE = {
  id: 'f1',
  fileName: 'Kế hoạch.pdf',
  mimeType: 'application/pdf',
  size: 2048,
  url: '/api/v1/files/announcements/a1/x.pdf?exp=1&sig=s&name=K',
  previewUrl: '/api/v1/files/announcements/a1/x.pdf?exp=1&sig=s'
}
const DOC = {
  ...FILE,
  id: 'f2',
  fileName: 'Mẫu.docx',
  mimeType: 'application/msword',
  previewUrl: null
}

function ann(o: Partial<AnnouncementDto>): AnnouncementDto {
  return {
    id: 'a1',
    title: 'Họp phụ huynh',
    body: 'Nội dung A',
    priority: 'NORMAL',
    pinned: false,
    classId: null,
    className: null,
    authorName: 'Cô Hoa',
    read: true,
    canEdit: true,
    attachments: [],
    createdAt: '2026-12-09T01:00:00Z',
    updatedAt: '2026-12-09T01:00:00Z',
    ...o
  }
}

let uploads: { id: string; name: string }[] = []
let deletes: string[] = []
let items: AnnouncementDto[] = []

beforeEach(() => {
  pdf.getDocument.mockReset()
  pdf.getDocument.mockImplementation(() => ({
    promise: new Promise(() => undefined),
    destroy: () => undefined
  }))
  uploads = []
  deletes = []
  items = [ann({ attachments: [FILE, DOC] }), ann({ id: 'a2', title: 'Không file' })]
  setViewport(1440)
  server.use(
    http.get('*/api/v1/announcements', () =>
      HttpResponse.json({ items, total: items.length, unreadCount: 0 })
    ),
    http.post('*/api/v1/announcements', () =>
      HttpResponse.json(ann({ id: 'new' }), { status: 201 })
    ),
    http.post('*/api/v1/announcements/:id/attachments', async ({ request, params }) => {
      const text = await request.text()
      uploads.push({ id: String(params.id), name: /filename="([^"]+)"/.exec(text)?.[1] ?? '' })
      return HttpResponse.json(ann({}), { status: 201 })
    }),
    http.delete('*/api/v1/announcements/:id/attachments/:attId', ({ params }) => {
      deletes.push(String(params.attId))
      return HttpResponse.json(ann({ attachments: [DOC] }))
    }),
    http.get('*/api/v1/classes', () => HttpResponse.json([]))
  )
})

const manager = () =>
  makeMe({ user: { role: 'PRINCIPAL', classId: null, className: null }, homeroomClasses: [] })

it('danh sách hiện 📎 n; chi tiết có tên, dung lượng, Tải về, không còn nút Xem trước', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  expect(await screen.findByLabelText('2 tệp đính kèm')).toHaveTextContent('📎 2')
  expect(screen.queryByLabelText('0 tệp đính kèm')).toBeNull()
  await user.click(screen.getAllByRole('button', { name: 'Xem' })[0]!)
  expect(await screen.findByText(/Kế hoạch\.pdf/)).toBeInTheDocument()
  expect(screen.getAllByText('2.0 KB')).toHaveLength(2)
  const downloads = screen.getAllByRole('link', { name: /Tải về/ })
  expect(downloads[0]).toHaveAttribute('href', FILE.url)
  expect(screen.queryByRole('link', { name: /Xem trước/ })).toBeNull()
  expect(screen.getByText('Tệp Word/Excel/PowerPoint cần tải về để xem')).toBeInTheDocument()
})

it('đăng thông báo kèm file: tải lên từng file sau khi tạo; file sai đuôi bị loại', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  await user.type(screen.getByLabelText('Tiêu đề'), 'T')
  await user.type(screen.getByLabelText('Nội dung'), 'N')
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const good = new File(['%PDF-1.4'], 'bao-cao.pdf', { type: 'application/pdf' })
  const bad = new File(['MZ'], 'virus.exe', { type: 'application/octet-stream' })
  const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.pdf')
  fireEvent.change(input, { target: { files: [good, bad, big] } })
  expect(await screen.findByText(/big\.pdf.*10 MB/)).toBeInTheDocument()
  expect(await screen.findByText(/virus\.exe.*chỉ nhận PDF/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  await waitFor(() => expect(uploads.map((u) => u.id)).toEqual(['new']))
  expect(await screen.findByText('Đã đăng thông báo')).toBeInTheDocument()
})

it('làm mới danh sách sau khi tải tệp đính kèm xong', async () => {
  let listCalls = 0
  server.use(
    http.get('*/api/v1/announcements', () => {
      listCalls++
      return HttpResponse.json({ items, total: items.length, unreadCount: 0 })
    })
  )
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  await user.type(screen.getByLabelText('Tiêu đề'), 'T')
  await user.type(screen.getByLabelText('Nội dung'), 'N')
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, {
    target: { files: [new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' })] }
  })
  await user.click(screen.getByRole('button', { name: 'Đăng' }))
  await waitFor(() => expect(uploads).toHaveLength(1))
  await screen.findByText('Đã đăng thông báo')
  // 1 lần tải đầu + 1 sau khi tạo + 1 sau khi tải tệp
  await waitFor(() => expect(listCalls).toBeGreaterThanOrEqual(3))
})

it('quá 5 file hoặc quá 10 MB bị từ chối phía client', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: /Tạo thông báo/ }))
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const six = Array.from({ length: 6 }, (_, i) => new File(['x'], `f${i}.pdf`))
  fireEvent.change(input, { target: { files: six } })
  expect((await screen.findAllByText('Mỗi thông báo tối đa 5 tệp')).length).toBeGreaterThan(0)
})

it('sửa: xóa tệp đã đính kèm gọi DELETE', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await screen.findByLabelText('2 tệp đính kèm')
  await user.click(screen.getAllByRole('button', { name: 'Sửa' })[0]!)
  await user.click(await screen.findByRole('button', { name: 'Xóa tệp Kế hoạch.pdf' }))
  await waitFor(() => expect(deletes).toEqual(['f1']))
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Xóa tệp Kế hoạch.pdf' })).toBeNull()
  )
})

const IMG = {
  id: 'f3',
  fileName: 'Ảnh.png',
  mimeType: 'image/png',
  size: 100,
  url: '/api/v1/files/announcements/a1/i.png?name=A',
  previewUrl: '/api/v1/files/announcements/a1/i.png?exp=1'
}

it('xem thông báo: ảnh hiện sẵn (lazy, alt là tên tệp), PDF được dựng, hộp rộng hơn', async () => {
  items = [ann({ attachments: [FILE, IMG] })]
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  expect(pdf.getDocument).not.toHaveBeenCalled()
  await user.click(await screen.findByRole('button', { name: 'Xem' }))
  const img = await screen.findByAltText('Ảnh.png')
  expect(img).toHaveAttribute('loading', 'lazy')
  expect(img).toHaveAttribute('src', IMG.previewUrl)
  await waitFor(() => expect(pdf.getDocument).toHaveBeenCalledTimes(1))
  expect(document.querySelector('.ant-modal')).toHaveStyle({ width: '900px' })
})

it('hộp Sửa vẫn giữ danh sách gọn có Xem trước', async () => {
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await screen.findByLabelText('2 tệp đính kèm')
  await user.click(screen.getAllByRole('button', { name: 'Sửa' })[0]!)
  expect(await screen.findByRole('link', { name: /Xem trước/ })).toBeInTheDocument()
})

it('đang xem: danh sách làm tươi hoặc đổi trang không đóng hộp, không tải lại tệp', async () => {
  items = [ann({ attachments: [IMG] })]
  const { user, queryClient } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: 'Xem' }))
  const img = await screen.findByAltText('Ảnh.png')
  // danh sách mới: link ký đổi, tiêu đề đổi
  items = [
    ann({
      title: 'Họp phụ huynh (sửa)',
      attachments: [{ ...IMG, previewUrl: IMG.previewUrl + '&sig=2' }]
    })
  ]
  await queryClient.invalidateQueries({ queryKey: ['announcements'] })
  await waitFor(() => expect(screen.getAllByText('Họp phụ huynh (sửa)').length).toBeGreaterThan(1))
  expect(screen.getByAltText('Ảnh.png')).toBe(img)
  expect(img).toHaveAttribute('src', IMG.previewUrl)
  // danh sách rỗng (như đổi sang trang khác): hộp vẫn mở
  items = []
  await queryClient.invalidateQueries({ queryKey: ['announcements'] })
  await screen.findByText('Chưa có thông báo nào')
  expect(screen.getByAltText('Ảnh.png')).toBeInTheDocument()
})
