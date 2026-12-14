import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  getDocument: vi.fn(),
  destroy: vi.fn(),
  renders: [] as { cancel: ReturnType<typeof vi.fn>; page: number }[]
}))

vi.mock('../../src/pages/academics/announcements/pdfjs', () => ({
  loadPdfjs: () => Promise.resolve({ getDocument: h.getDocument }),
  pdfOptions: (url: string) => ({ url })
}))

import { PdfViewer } from '../../src/pages/academics/announcements/PdfViewer'

function fakeDoc(pages: number) {
  return {
    numPages: pages,
    getPage: (n: number) =>
      Promise.resolve({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 600 * scale,
          height: 800 * scale
        }),
        render: () => {
          const cancel = vi.fn()
          h.renders.push({ cancel, page: n })
          return { promise: Promise.resolve(), cancel }
        },
        cleanup: () => undefined
      })
  }
}

class IO {
  static all: IO[] = []
  constructor(public cb: (e: { isIntersecting: boolean }[]) => void) {
    IO.all.push(this)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  h.renders = []
  h.getDocument.mockReset()
  h.destroy.mockReset()
  IO.all = []
  vi.stubGlobal('IntersectionObserver', undefined)
  HTMLCanvasElement.prototype.getContext = (() => ({})) as never
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 400 })
})
afterEach(() => vi.unstubAllGlobals())

const ok = (pages: number) =>
  h.getDocument.mockImplementation(() => ({
    promise: Promise.resolve(fakeDoc(pages)),
    destroy: h.destroy
  }))

it('hiện mọi trang với nhãn truy cập và vẽ từng trang', async () => {
  ok(3)
  render(<PdfViewer url="/a.pdf" fileName="Kế hoạch.pdf" />)
  expect(await screen.findByLabelText('Trang 2/3 của Kế hoạch.pdf')).toBeInTheDocument()
  expect(screen.getByLabelText('Trang 3/3 của Kế hoạch.pdf')).toBeInTheDocument()
  await waitFor(() => expect(h.renders).toHaveLength(3))
  expect(h.getDocument.mock.calls[0]![0]).toMatchObject({ url: '/a.pdf' })
})

it('đóng thì hủy tài liệu (destroy)', async () => {
  ok(1)
  const { unmount } = render(<PdfViewer url="/a.pdf" fileName="a.pdf" />)
  await screen.findByLabelText('Trang 1/1 của a.pdf')
  unmount()
  expect(h.destroy).toHaveBeenCalled()
})

it('chưa gần khung nhìn thì chưa tải tài liệu; vào gần mới tải', async () => {
  ok(1)
  vi.stubGlobal('IntersectionObserver', IO)
  render(<PdfViewer url="/a.pdf" fileName="a.pdf" />)
  expect(h.getDocument).not.toHaveBeenCalled()
  act(() => IO.all[0]!.cb([{ isIntersecting: true }]))
  await screen.findByLabelText('Trang 1/1 của a.pdf')
  expect(h.getDocument).toHaveBeenCalledTimes(1)
})

it('lỗi: câu tiếng Việt + Thử lại làm tươi rồi tải lại; PDF mật khẩu có câu riêng', async () => {
  h.getDocument.mockImplementationOnce(() => ({
    promise: Promise.reject(Object.assign(new Error('x'), { name: 'InvalidPDFException' })),
    destroy: h.destroy
  }))
  const refresh = vi.fn(() => Promise.resolve())
  render(<PdfViewer url="/a.pdf" fileName="a.pdf" onRefresh={refresh} />)
  expect(await screen.findByText(/Không hiển thị được tệp PDF/)).toBeInTheDocument()
  ok(1)
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByLabelText('Trang 1/1 của a.pdf')
  expect(refresh).toHaveBeenCalled()

  h.getDocument.mockImplementationOnce(() => ({
    promise: Promise.reject(Object.assign(new Error('x'), { name: 'PasswordException' })),
    destroy: h.destroy
  }))
  render(<PdfViewer url="/b.pdf" fileName="b.pdf" />)
  expect(await screen.findByText(/có mật khẩu/)).toBeInTheDocument()
})

it('đổi url khi làm tươi danh sách không tải lại tài liệu', async () => {
  ok(1)
  const { rerender } = render(<PdfViewer url="/a.pdf?sig=1" fileName="a.pdf" />)
  await screen.findByLabelText('Trang 1/1 của a.pdf')
  rerender(<PdfViewer url="/a.pdf?sig=2" fileName="a.pdf" />)
  await new Promise((r) => setTimeout(r, 20))
  expect(h.getDocument).toHaveBeenCalledTimes(1)
})

it('PDF dài: chỉ lấy kích thước 60 trang đầu; Hiện tiếp 60 trang; nhãn dùng tổng số thật', async () => {
  const doc = fakeDoc(150)
  const asked: number[] = []
  const inner = doc.getPage
  doc.getPage = (n: number) => {
    asked.push(n)
    return inner(n)
  }
  h.getDocument.mockImplementation(() => ({ promise: Promise.resolve(doc), destroy: h.destroy }))
  render(<PdfViewer url="/a.pdf" fileName="Bảng.pdf" converted />)
  expect(await screen.findByLabelText('Trang 60/150 của Bảng.pdf')).toBeInTheDocument()
  expect(screen.queryByLabelText('Trang 61/150 của Bảng.pdf')).toBeNull()
  expect(Math.max(...asked)).toBe(60)
  fireEvent.click(screen.getByRole('button', { name: 'Hiện tiếp 60 trang' }))
  expect(await screen.findByLabelText('Trang 120/150 của Bảng.pdf')).toBeInTheDocument()
  expect(Math.max(...asked.filter((n) => n <= 120))).toBe(120)
  fireEvent.click(await screen.findByRole('button', { name: 'Hiện tiếp 60 trang' }))
  expect(await screen.findByLabelText('Trang 150/150 của Bảng.pdf')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Hiện tiếp 60 trang' })).toBeNull()
})

it('bản chuyển từ Office lỗi dùng câu "Không hiển thị được tệp"', async () => {
  h.getDocument.mockImplementationOnce(() => ({
    promise: Promise.reject(Object.assign(new Error('x'), { name: 'InvalidPDFException' })),
    destroy: h.destroy
  }))
  render(<PdfViewer url="/a.pdf" fileName="a.docx" converted />)
  expect(await screen.findByText(/Không hiển thị được tệp \(/)).toBeInTheDocument()
})

function sizedDoc(sizes: [number, number][]) {
  return {
    numPages: sizes.length,
    getPage: (n: number) =>
      Promise.resolve({
        getViewport: ({ scale }: { scale: number }) => ({
          width: sizes[n - 1]![0] * scale,
          height: sizes[n - 1]![1] * scale
        }),
        render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
        cleanup: () => undefined
      })
  }
}
const useDoc = (d: ReturnType<typeof sizedDoc>) =>
  h.getDocument.mockImplementation(() => ({ promise: Promise.resolve(d), destroy: h.destroy }))

it('trang trống (cao 0pt) bị bỏ qua, trang khác vẫn hiện với tổng số thật', async () => {
  useDoc(
    sizedDoc([
      [600, 800],
      [600, 0],
      [600, 800]
    ])
  )
  render(<PdfViewer url="/a.pdf" fileName="a.pdf" />)
  expect(await screen.findByLabelText('Trang 3/3 của a.pdf')).toBeInTheDocument()
  expect(screen.queryByLabelText('Trang 2/3 của a.pdf')).toBeNull()
})

it('trang rất cao chia thành các lát, lát sau có nhãn "phần k"', async () => {
  useDoc(sizedDoc([[578, 75000]]))
  render(<PdfViewer url="/a.pdf" fileName="long.pdf" />)
  expect(await screen.findByLabelText('Trang 1/1 của long.pdf')).toBeInTheDocument()
  expect(screen.getByLabelText('Trang 1/1 của long.pdf, phần 2')).toBeInTheDocument()
  expect(screen.getAllByRole('img').length).toBeGreaterThan(20)
})

it('mỗi lát vẽ đúng phần của trang (offsetY dịch dần), không vẽ lại phần đầu', async () => {
  const offsets: number[] = []
  const doc = sizedDoc([[600, 9000]])
  const getPage = doc.getPage
  useDoc({
    ...doc,
    getPage: async (n: number) => {
      const p = await getPage(n)
      const gv = p.getViewport as (o: { scale: number; offsetY?: number }) => never
      return {
        ...p,
        getViewport: (o: { scale: number; offsetY?: number }) => {
          if (o.offsetY !== undefined) offsets.push(Math.round(o.offsetY / o.scale))
          return gv(o)
        }
      }
    }
  } as never)
  render(<PdfViewer url="/a.pdf" fileName="cao.pdf" />)
  await screen.findByLabelText('Trang 1/1 của cao.pdf, phần 4')
  // khung 400 px, trang 600 pt ⇒ lát 1600 px = 2400 pt
  await waitFor(() =>
    expect([...new Set(offsets)].map(Math.abs).sort((a, b) => a - b)).toEqual([0, 2400, 4800, 7200])
  )
  expect(offsets.every((o) => o <= 0)).toBe(true)
})

it('tài liệu chỉ có trang trống ⇒ có câu giải thích', async () => {
  useDoc(sizedDoc([[48, 0]]))
  render(<PdfViewer url="/a.pdf" fileName="trong.xlsx" converted sheet />)
  expect(await screen.findByText('Tệp này không có nội dung để hiện.')).toBeInTheDocument()
})

it('bảng rộng: có dòng hướng dẫn và khung cuộn ngang; bảng vừa khung thì không', async () => {
  useDoc(sizedDoc([[4130, 528]]))
  const { unmount } = render(<PdfViewer url="/a.pdf" fileName="tkb.xlsx" converted sheet />)
  expect(await screen.findByText('Bảng rộng: cuộn ngang để xem hết.')).toBeInTheDocument()
  const region = screen.getByRole('region', { name: /tkb\.xlsx/ })
  expect(region).toHaveAttribute('tabindex', '0')
  expect(region).toHaveStyle({ overflowX: 'auto' })
  unmount()
  useDoc(sizedDoc([[200, 300]]))
  render(<PdfViewer url="/a.pdf" fileName="nho.xlsx" converted sheet />)
  await screen.findByLabelText('Trang 1/1 của nho.xlsx')
  expect(screen.queryByText('Bảng rộng: cuộn ngang để xem hết.')).toBeNull()
})
