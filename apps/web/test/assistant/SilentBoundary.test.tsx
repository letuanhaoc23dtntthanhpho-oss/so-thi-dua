import { Suspense, lazy } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SilentBoundary } from '../../src/assistant/SilentBoundary'
import { tourStore } from '../../src/assistant/tour-store'
import { createAppRouter } from '../../src/router'

function Boom(): never {
  throw new Error('Failed to fetch dynamically imported module')
}

describe('SilentBoundary', () => {
  it('lỗi render không làm hỏng phần còn lại của app', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <div>
        <p>Trang vẫn chạy</p>
        <SilentBoundary>
          <Boom />
        </SilentBoundary>
      </div>
    )
    expect(screen.getByText('Trang vẫn chạy')).toBeInTheDocument()
  })

  it('chunk lười tải thất bại (tab cũ sau deploy) cũng chỉ ẩn phần phụ', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const Broken = lazy(() =>
      Promise.reject(new Error('Failed to fetch dynamically imported module'))
    )
    render(
      <div>
        <p>Trang vẫn chạy</p>
        <SilentBoundary>
          <Suspense fallback={null}>
            <Broken />
          </Suspense>
        </SilentBoundary>
      </div>
    )
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByText('Trang vẫn chạy')).toBeInTheDocument()
  })

  it('bắt lỗi thì dừng tour (robot không biến mất mà tour vẫn "chạy")', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    tourStore.start([{ target: 'nav.scoring', title: 't', body: 'b' }])
    expect(tourStore.getState().active).toBe(true)
    render(
      <SilentBoundary>
        <Boom />
      </SilentBoundary>
    )
    expect(tourStore.getState().active).toBe(false)
  })

  it('route gốc có errorElement', () => {
    const router = createAppRouter()
    expect(router.routes[0]!.errorElement).toBeTruthy()
    router.dispose()
  })
})
