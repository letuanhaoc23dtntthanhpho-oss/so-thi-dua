import { beforeEach, describe, expect, it } from 'vitest'
import {
  CHAT_OWNER_KEY,
  CHAT_STORAGE_KEY,
  clearChat,
  loadChat,
  saveChat
} from '../../src/assistant/chat-storage'

beforeEach(() => sessionStorage.clear())

describe('chat-storage', () => {
  it('bỏ bước có id lạ; hết bước thì bỏ cả thẻ lộ trình nhưng giữ tin nhắn', () => {
    sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'a',
          role: 'assistant',
          text: 'một phần',
          steps: [
            { target: 'nav.scoring', title: 't', body: 'b' },
            { target: 'bịa.đặt', title: 't', body: 'b' }
          ]
        },
        {
          id: 'b',
          role: 'assistant',
          text: 'toàn lạ',
          steps: [{ target: 'xoa.het', title: 't', body: 'b' }]
        },
        { id: 'c', role: 'assistant', text: 'rác', steps: 'không phải mảng' }
      ])
    )
    const [a, b, c] = loadChat()
    expect(a!.steps!.map((s) => s.target)).toEqual(['nav.scoring'])
    expect(b!.text).toBe('toàn lạ')
    expect(b!.steps).toBeUndefined()
    expect(c!.steps).toBeUndefined()
  })

  it('đổi chủ: lịch sử của chủ cũ bị xóa; cùng chủ thì giữ', () => {
    saveChat([{ id: '1', role: 'user', text: 'x' }], 'u1')
    expect(loadChat('u1')).toHaveLength(1)
    expect(loadChat('u2')).toEqual([])
    expect(sessionStorage.getItem(CHAT_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(CHAT_OWNER_KEY)).toBeNull()
  })

  it('clearChat xóa cả lịch sử lẫn chủ', () => {
    saveChat([{ id: '1', role: 'user', text: 'x' }], 'u1')
    clearChat()
    expect(loadChat()).toEqual([])
  })
})
