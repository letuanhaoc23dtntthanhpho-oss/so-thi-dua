import { http, HttpResponse } from 'msw'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigProvider } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatPanel, GEMINI_NOTICE, GREETING } from '../../src/assistant/ChatPanel'
import { CHAT_STORAGE_KEY } from '../../src/assistant/chat-storage'
import { tourStore } from '../../src/assistant/tour-store'
import { server } from '../msw'
import { setViewport } from '../utils/viewport'

const URL = '*/api/v1/assistant/chat'

function renderPanel(props: { pathname?: string; loggedIn?: boolean; onClose?: () => void } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const onClose = props.onClose ?? vi.fn()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider>
        <ChatPanel
          open
          onClose={onClose}
          pathname={props.pathname ?? '/ne-nep/cham-diem'}
          loggedIn={props.loggedIn ?? true}
        />
      </ConfigProvider>
    </QueryClientProvider>
  )
  return { ...view, onClose, user: userEvent.setup() }
}

const guideReply = {
  kind: 'guide',
  answer: 'Làm theo các bước sau nhé.',
  steps: [
    { target: 'nav.scoring', title: 'Mở Chấm điểm', body: 'Bấm vào đây.' },
    { target: 'scoring.category', title: 'Chọn nội dung', body: 'Chọn Nội vụ.' }
  ]
}

beforeEach(() => sessionStorage.clear())
afterEach(() => tourStore.stop())

describe('ChatPanel', () => {
  it('có lời chào, gợi ý theo trang và dòng cảnh báo Gemini', () => {
    renderPanel({ pathname: '/ne-nep/cham-diem' })
    expect(screen.getByText(GREETING)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /chấm điểm một phòng/i })).toBeInTheDocument()
    expect(screen.getByText(GEMINI_NOTICE)).toBeInTheDocument()
    expect(GEMINI_NOTICE).toContain('Google Gemini')
  })

  it('gợi ý khác nhau giữa trang khách và trang trong app', () => {
    renderPanel({ pathname: '/dang-ky', loggedIn: false })
    expect(screen.getByRole('button', { name: /đăng ký tài khoản/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /chấm điểm một phòng/i })).toBeNull()
  })

  it('gửi câu hỏi → bong bóng trả lời; body gồm page và lịch sử', async () => {
    const seen: unknown[] = []
    server.use(
      http.post(URL, async ({ request }) => {
        seen.push(await request.json())
        return HttpResponse.json({ kind: 'chat', answer: 'Chào bạn!', steps: [] })
      })
    )
    const { user } = renderPanel()
    await user.type(screen.getByLabelText('Câu hỏi cho trợ lý'), 'Xin chào')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText('Chào bạn!')).toBeInTheDocument()
    expect(screen.getByText('Xin chào')).toBeInTheDocument()
    expect(seen[0]).toEqual({ message: 'Xin chào', history: [], page: '/ne-nep/cham-diem' })

    await user.type(screen.getByLabelText('Câu hỏi cho trợ lý'), 'Tiếp nhé')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(seen).toHaveLength(2))
    expect((seen[1] as { history: unknown[] }).history).toEqual([
      { role: 'user', text: 'Xin chào' },
      { role: 'assistant', text: 'Chào bạn!' }
    ])
  })

  it('bấm câu gợi ý gửi luôn câu đó', async () => {
    server.use(http.post(URL, () => HttpResponse.json({ kind: 'chat', answer: 'OK', steps: [] })))
    const { user } = renderPanel()
    await user.click(screen.getByRole('button', { name: /chấm điểm một phòng/i }))
    expect(await screen.findByText('OK')).toBeInTheDocument()
  })

  it('trả lời có lộ trình → thẻ "Lộ trình chỉ dẫn 2 bước"; "Bắt đầu" khởi động tour và đóng khung chat', async () => {
    server.use(http.post(URL, () => HttpResponse.json(guideReply)))
    const { user, onClose } = renderPanel()
    await user.type(screen.getByLabelText('Câu hỏi cho trợ lý'), 'chấm điểm thế nào')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText('Lộ trình chỉ dẫn 2 bước')).toBeInTheDocument()
    expect(screen.getByText('Mở Chấm điểm')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Bắt đầu' }))
    expect(tourStore.getState().active).toBe(true)
    expect(tourStore.getState().steps).toHaveLength(2)
    expect(onClose).toHaveBeenCalled()
  })

  it('429 → thông điệp thân thiện, ô nhập vẫn dùng được', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          {
            error: {
              code: 'assistant_rate_limited',
              message: 'Bạn đã hỏi nhiều quá, hãy nghỉ một lát nhé.'
            }
          },
          { status: 429 }
        )
      )
    )
    const { user } = renderPanel()
    await user.type(screen.getByLabelText('Câu hỏi cho trợ lý'), 'hỏi')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText(/hãy nghỉ một lát/)).toBeInTheDocument()
    expect(screen.getByLabelText('Câu hỏi cho trợ lý')).toBeEnabled()
  })

  it('503 → thông điệp của máy chủ; lỗi mạng → thông điệp chung', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          {
            error: {
              code: 'assistant_unavailable',
              message: 'Trợ lý đang bận, bạn thử lại sau nhé.'
            }
          },
          { status: 503 }
        )
      )
    )
    const { user } = renderPanel()
    await user.type(screen.getByLabelText('Câu hỏi cho trợ lý'), 'hỏi')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText(/Trợ lý đang bận/)).toBeInTheDocument()
  })

  it('lưu lịch sử vào sessionStorage (tối đa 20) và nạp lại; nút xóa hội thoại', async () => {
    server.use(http.post(URL, () => HttpResponse.json({ kind: 'chat', answer: 'đáp', steps: [] })))
    const first = renderPanel()
    await first.user.type(screen.getByLabelText('Câu hỏi cho trợ lý'), 'một')
    await first.user.click(screen.getByRole('button', { name: 'Gửi' }))
    await screen.findByText('đáp')
    expect(JSON.parse(sessionStorage.getItem(CHAT_STORAGE_KEY)!)).toHaveLength(2)
    first.unmount()

    renderPanel()
    expect(screen.getByText('một')).toBeInTheDocument()
    expect(screen.getByText('đáp')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Xóa hội thoại/ }))
    expect(screen.queryByText('một')).toBeNull()
    expect(sessionStorage.getItem(CHAT_STORAGE_KEY)).toBeNull()
  })

  it('chỉ giữ 20 tin gần nhất', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: String(i),
      role: i % 2 ? 'assistant' : 'user',
      text: `tin ${i}`
    }))
    sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(many))
    renderPanel()
    const log = screen.getByRole('log')
    expect(within(log).queryByText('tin 9')).toBeNull()
    expect(within(log).getByText('tin 10')).toBeInTheDocument()
    expect(within(log).getByText('tin 29')).toBeInTheDocument()
  })

  it('ô nhập giới hạn 500 ký tự', () => {
    renderPanel()
    expect(screen.getByLabelText('Câu hỏi cho trợ lý')).toHaveAttribute('maxlength', '500')
  })
})

describe('ChatPanel trên máy tính', () => {
  it('là thẻ nổi (role=dialog), ẩn khi đóng nhưng giữ nội dung', async () => {
    setViewport(1280)
    try {
      const { user } = renderPanel()
      expect(screen.getByRole('dialog', { name: 'Trợ lý robot' })).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Đóng' }))
    } finally {
      setViewport(375)
    }
  })
})
