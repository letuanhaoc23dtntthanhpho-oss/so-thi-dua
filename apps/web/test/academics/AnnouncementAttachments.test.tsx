import { http, HttpResponse } from 'msw'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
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
  previewUrl: '/api/v1/files/announcements/a1/x.pdf?exp=1&sig=s',
  previewStatus: 'ready' as const
}
const DOC = {
  ...FILE,
  id: 'f2',
  fileName: 'Mẫu.docx',
  mimeType: 'application/msword',
  previewUrl: null,
  previewStatus: 'none' as const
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
    http.get('*/api/v1/announcements/:id', ({ params }) => {
      const a = items.find((x) => x.id === params.id)
      return a
        ? HttpResponse.json(a)
        : HttpResponse.json({ error: { code: 'not_found', message: 'x' } }, { status: 404 })
    }),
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
  previewUrl: '/api/v1/files/announcements/a1/i.png?exp=1',
  previewStatus: 'ready' as const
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

const PENDING = { ...DOC, id: 'f4', fileName: 'Bảng.xlsx', previewStatus: 'pending' as const }
const READY_DOC = {
  ...DOC,
  id: 'f5',
  fileName: 'Kế hoạch.docx',
  previewUrl: '/api/v1/files/announcements/a1/p.pdf?exp=1&sig=s',
  previewStatus: 'ready' as const
}

it('tệp Word đã chuyển xong thì hiện bằng PdfViewer; hộp Sửa có nút Xem trước', async () => {
  items = [ann({ attachments: [READY_DOC] })]
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: 'Xem' }))
  await waitFor(() => expect(pdf.getDocument).toHaveBeenCalledTimes(1))
  expect(pdf.getDocument.mock.calls[0]![0]).toMatchObject({ url: READY_DOC.previewUrl })
  expect(screen.queryByText('Tệp Word/Excel/PowerPoint cần tải về để xem')).toBeNull()
})

it('tệp Office đang chuyển: khung chờ; không chuyển được: câu hướng dẫn tải về', async () => {
  items = [ann({ attachments: [PENDING, { ...DOC, previewStatus: 'failed' as const }] })]
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await user.click(await screen.findByRole('button', { name: 'Xem' }))
  const wait = await screen.findByRole('status')
  expect(wait).toHaveTextContent('Đang chuẩn bị bản xem, thường mất vài giây…')
  expect(
    screen.getByText('Không tạo được bản xem cho tệp này, hãy tải về để xem')
  ).toBeInTheDocument()
})

it('hộp Sửa: tệp Office đã ready có nút Xem trước', async () => {
  items = [ann({ attachments: [READY_DOC] })]
  const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
  await screen.findByLabelText('1 tệp đính kèm')
  await user.click(screen.getByRole('button', { name: 'Sửa' }))
  expect(await screen.findByRole('link', { name: /Xem trước/ })).toBeInTheDocument()
})

it('đang xem tệp chờ chuyển: tự làm tươi 3 giây/lần rồi 15 giây/lần, qua lỗi mạng, dừng khi xong', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    let calls = 0
    let mode: 'pending' | 'error' | 'done' = 'pending'
    items = [ann({ attachments: [PENDING] })]
    server.use(
      http.get('*/api/v1/announcements/:id', () => {
        calls++
        if (mode === 'error') return HttpResponse.error()
        const att = mode === 'done' ? [{ ...READY_DOC, id: 'f4' }] : [PENDING]
        return HttpResponse.json(ann({ attachments: att }))
      })
    )
    const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
    await user.click(await screen.findByRole('button', { name: 'Xem' }))
    await screen.findByRole('status')
    await waitFor(() => expect(calls).toBe(1))
    const base = calls
    await act(() => vi.advanceTimersByTimeAsync(3100))
    await waitFor(() => expect(calls).toBe(base + 1))
    mode = 'error'
    await act(() => vi.advanceTimersByTimeAsync(3100))
    await waitFor(() => expect(calls).toBe(base + 2))
    // lỗi mạng tạm thời: hộp vẫn mở, vẫn chờ, nhịp sau vẫn chạy
    expect(screen.getByRole('status')).toBeInTheDocument()
    // qua phút đầu thì giãn nhịp thành 15 giây
    mode = 'pending'
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    const slow = calls
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(calls - slow).toBeLessThanOrEqual(2)
    expect(calls - slow).toBeGreaterThanOrEqual(1)
    mode = 'done'
    await act(() => vi.advanceTimersByTimeAsync(15_100))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    const after = calls
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(calls).toBe(after)
  } finally {
    vi.useRealTimers()
  }
})

it('đang xem mà thông báo rời danh sách (vd. lọc Chưa đọc): bản xem vẫn được cập nhật theo id', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    let ready = false
    let listed = true
    server.use(
      http.get('*/api/v1/announcements', () =>
        HttpResponse.json({
          items: listed ? [ann({ read: false, attachments: [PENDING] })] : [],
          total: listed ? 1 : 0,
          unreadCount: 0
        })
      ),
      http.post('*/api/v1/announcements/:id/read', () => {
        listed = false // đã đọc ⇒ không còn khớp bộ lọc
        return HttpResponse.json({})
      }),
      http.get('*/api/v1/announcements/:id', () =>
        HttpResponse.json(ann({ attachments: [ready ? { ...READY_DOC, id: 'f4' } : PENDING] }))
      )
    )
    const { user } = renderWithProviders(<AnnouncementsTab />, { me: manager() })
    await user.click(await screen.findByRole('button', { name: 'Xem' }))
    await screen.findByRole('status')
    await screen.findByText('Chưa có thông báo nào')
    ready = true
    await act(() => vi.advanceTimersByTimeAsync(3100))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    await waitFor(() => expect(pdf.getDocument).toHaveBeenCalledTimes(1))
  } finally {
    vi.useRealTimers()
  }
})
