import { act, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router'
import { ConfigProvider } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GuideStep } from '@sotd/shared'
import { TourOverlay } from '../../src/assistant/TourOverlay'
import { tourStore } from '../../src/assistant/tour-store'

const step = (target: string, extra: Partial<GuideStep> = {}): GuideStep => ({
  target: target as GuideStep['target'],
  title: `Tiêu đề ${target}`,
  body: `Nội dung ${target}`,
  ...extra
})

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>
}

function Shell({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <Where />
      <nav>
        <Link to="/ne-nep/cham-diem" data-guide="nav.scoring">
          Chấm điểm
        </Link>
        <Link to="/khac" data-testid="other">
          Trang khác
        </Link>
      </nav>
      {children}
      <TourOverlay />
    </>
  )
}

function mountApp(opts: { start?: string; scoringPage?: React.ReactNode } = {}) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Shell /> },
      {
        path: '/ne-nep/cham-diem',
        element: (
          <Shell>
            {opts.scoringPage ?? <div data-guide="scoring.category">Nội dung chấm</div>}
          </Shell>
        )
      },
      { path: '/khac', element: <Shell /> }
    ],
    { initialEntries: [opts.start ?? '/'] }
  )
  render(
    <ConfigProvider>
      <RouterProvider router={router} />
    </ConfigProvider>
  )
  return router
}

const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('TourOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    act(() => tourStore.stop())
    vi.useRealTimers()
  })

  it('không hiện gì khi chưa có tour', () => {
    mountApp()
    expect(screen.queryByTestId('tour-root')).toBeNull()
  })

  it('hiện "Bước 1/2" với phần tử có sẵn và viền không chặn bấm', async () => {
    mountApp()
    act(() => tourStore.start([step('nav.scoring'), step('scoring.category')]))
    await tick(50)
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
    expect(screen.getByText('Nội dung nav.scoring')).toBeInTheDocument()
    const hl = screen.getByTestId('tour-highlight')
    expect(hl).toHaveStyle({ pointerEvents: 'none' })
    expect(Number(hl.style.zIndex)).toBeGreaterThanOrEqual(2000)
  })

  it('bấm đúng phần tử → sau 300 ms sang bước 2 (xuyên trang)', async () => {
    mountApp()
    act(() => tourStore.start([step('nav.scoring'), step('scoring.category')]))
    await tick(50)
    fireEvent.click(screen.getByText('Chấm điểm'))
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
    await tick(299)
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
    await tick(5)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('/ne-nep/cham-diem')
    // bước 2 đã tìm thấy phần tử ở trang mới
    expect(screen.getByTestId('tour-highlight')).toBeInTheDocument()
  })

  it('bước ở trang khác → tự chuyển trang rồi chờ phần tử', async () => {
    const router = mountApp()
    act(() => tourStore.start([step('scoring.category')]))
    await tick(50)
    expect(router.state.location.pathname).toBe('/ne-nep/cham-diem')
    expect(screen.getByText('Bước 1/1')).toBeInTheDocument()
    expect(screen.getByTestId('tour-highlight')).toBeInTheDocument()
  })

  it('phần tử xuất hiện muộn (1 giây) vẫn được tìm thấy', async () => {
    mountApp({ start: '/ne-nep/cham-diem', scoringPage: <div id="slot" /> })
    act(() => tourStore.start([step('scoring.save')]))
    await tick(1000)
    expect(screen.queryByTestId('tour-highlight')).toBeNull()
    act(() => {
      const el = document.createElement('button')
      el.setAttribute('data-guide', 'scoring.save')
      el.textContent = 'Lưu phiếu'
      document.getElementById('slot')!.appendChild(el)
    })
    await tick(300)
    expect(screen.getByTestId('tour-highlight')).toBeInTheDocument()
  })

  it('không thấy sau 8 giây → thẻ "Mình chưa thấy mục này" với Thử lại / Bỏ qua bước', async () => {
    mountApp({ start: '/ne-nep/cham-diem', scoringPage: <div /> })
    act(() => tourStore.start([step('scoring.save'), step('scoring.category')]))
    await tick(7900)
    expect(screen.queryByText(/Mình chưa thấy mục này/)).toBeNull()
    await tick(300)
    expect(screen.getByText(/Mình chưa thấy mục này/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua bước' }))
    await tick(50)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
  })

  it('Thử lại tìm lại từ đầu', async () => {
    mountApp({ start: '/ne-nep/cham-diem', scoringPage: <div id="slot" /> })
    act(() => tourStore.start([step('scoring.save')]))
    await tick(8100)
    expect(screen.getByText(/Mình chưa thấy mục này/)).toBeInTheDocument()
    act(() => {
      const el = document.createElement('button')
      el.setAttribute('data-guide', 'scoring.save')
      document.getElementById('slot')!.appendChild(el)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await tick(200)
    expect(screen.queryByText(/Mình chưa thấy mục này/)).toBeNull()
    expect(screen.getByTestId('tour-highlight')).toBeInTheDocument()
  })

  it('Quay lại / Tiếp theo / Hoàn tất / Bỏ qua', async () => {
    mountApp({ start: '/ne-nep/cham-diem' })
    act(() => tourStore.start([step('nav.scoring'), step('scoring.category')]))
    await tick(50)
    expect(screen.getByRole('button', { name: 'Quay lại' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }))
    await tick(50)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
    await tick(50)
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }))
    await tick(50)
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tất' }))
    expect(screen.queryByTestId('tour-root')).toBeNull()

    act(() => tourStore.start([step('nav.scoring')]))
    await tick(50)
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    expect(screen.queryByTestId('tour-root')).toBeNull()
  })

  it('Esc kết thúc tour', async () => {
    mountApp()
    act(() => tourStore.start([step('nav.scoring')]))
    await tick(50)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('tour-root')).toBeNull()
  })

  it('người dùng tự sang trang ngoài lộ trình → kết thúc tour', async () => {
    mountApp({ start: '/ne-nep/cham-diem' })
    act(() => tourStore.start([step('scoring.category'), step('scoring.save')]))
    await tick(50)
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('other'))
    await tick(50)
    expect(screen.queryByTestId('tour-root')).toBeNull()
  })

  it('bấm ô nhập liệu không tự sang bước sau', async () => {
    mountApp({
      start: '/ne-nep/cham-diem',
      scoringPage: <input data-guide="scoring.search" aria-label="tim" />
    })
    act(() => tourStore.start([step('scoring.search'), step('scoring.category')]))
    await tick(50)
    fireEvent.click(screen.getByLabelText('tim'))
    await tick(600)
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
  })

  it('chọn đúng phần tử đang hiển thị khi có hai bản (menu máy tính ẩn)', async () => {
    mountApp({
      start: '/ne-nep/cham-diem',
      scoringPage: (
        <>
          <div style={{ display: 'none' }}>
            <button data-guide="scoring.save" data-testid="hidden-one">
              A
            </button>
          </div>
          <button data-guide="scoring.save" data-testid="visible-one">
            B
          </button>
        </>
      )
    })
    act(() => tourStore.start([step('scoring.save')]))
    await tick(50)
    fireEvent.click(screen.getByTestId('visible-one'))
    await tick(400)
    expect(screen.queryByTestId('tour-root')).toBeNull() // bước duy nhất → Hoàn tất
  })

  it('bước mở nhóm menu (nav.discipline) tự bỏ qua khi bước kế đã thấy sẵn', async () => {
    mountApp({
      start: '/ne-nep/cham-diem',
      scoringPage: (
        <>
          <span data-guide="nav.discipline">Nề nếp</span>
          <a data-guide="nav.scoring">Chấm điểm menu</a>
        </>
      )
    })
    act(() => tourStore.start([step('nav.discipline'), step('nav.scoring')]))
    await tick(100)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
  })

  it('bước nav.more tự bỏ qua khi bước kế đã thấy sẵn (máy tính / ngăn kéo đã mở)', async () => {
    mountApp({
      start: '/ne-nep/cham-diem',
      scoringPage: (
        <>
          <button data-guide="nav.more">Thêm</button>
          <a data-guide="nav.scoring">Chấm điểm menu</a>
        </>
      )
    })
    act(() => tourStore.start([step('nav.more'), step('nav.scoring')]))
    await tick(100)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
  })

  it('bước nav.more giữ lại khi bước kế chưa thấy (điện thoại)', async () => {
    mountApp({
      start: '/ne-nep/cham-diem',
      scoringPage: <button data-guide="nav.more">Thêm</button>
    })
    act(() => tourStore.start([step('nav.more'), step('scoring.save')]))
    await tick(100)
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
  })

  it('có danh sách xổ antd đang mở: thẻ mờ và không nhận chuột; thẻ nằm trên ô chọn', async () => {
    mountApp({
      start: '/ne-nep/cham-diem',
      scoringPage: (
        <>
          <div className="ant-select" style={{ marginTop: 300 }}>
            <input data-guide="scoring.category" />
          </div>
          <div className="ant-select-dropdown">Danh sách</div>
        </>
      )
    })
    act(() => tourStore.start([step('scoring.category')]))
    await tick(100)
    const card = screen.getByTestId('tour-card')
    expect(card).toHaveStyle({ opacity: '0.3' })
    expect(screen.getByRole('dialog')).toHaveStyle({ pointerEvents: 'none' })
  })

  it('bấm đúng phần tử gây đổi trang (link menu) không làm dừng tour, kể cả khi bước sau không có route', async () => {
    mountApp()
    act(() => tourStore.start([step('nav.scoring'), step('user.avatar')]))
    await tick(50)
    fireEvent.click(screen.getByText('Chấm điểm'))
    await tick(50)
    expect(screen.getByTestId('where')).toHaveTextContent('/ne-nep/cham-diem')
    expect(screen.getByText('Bước 1/2')).toBeInTheDocument()
    await tick(300)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
  })

  it('bấm đúng phần tử gây đổi sang trang khác route bước sau vẫn không dừng tour', async () => {
    mountApp()
    act(() => tourStore.start([step('nav.scoring'), step('scoring.save')]))
    await tick(50)
    fireEvent.click(screen.getByText('Chấm điểm'))
    await tick(400)
    expect(screen.getByText('Bước 2/2')).toBeInTheDocument()
  })
})
