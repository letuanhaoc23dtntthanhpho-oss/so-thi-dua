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
