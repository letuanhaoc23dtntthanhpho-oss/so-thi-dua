import { isGuideTargetId, type GuideStep } from '@sotd/shared'

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  steps?: GuideStep[]
}

export const CHAT_STORAGE_KEY = 'qne-assistant-chat-v1'
export const CHAT_OWNER_KEY = 'qne-assistant-chat-owner-v1'
export const CHAT_MAX_MESSAGES = 20

/** Xóa lịch sử chat đã lưu (đăng xuất / đổi tài khoản) để không lộ cho người dùng kế tiếp. */
export function clearChat(): void {
  try {
    sessionStorage.removeItem(CHAT_STORAGE_KEY)
    sessionStorage.removeItem(CHAT_OWNER_KEY)
  } catch {
    /* bỏ qua */
  }
}

/** Chỉ giữ bước có id nằm trong catalog (dữ liệu sessionStorage có thể cũ/hỏng); không còn bước nào ⇒ bỏ cả thẻ lộ trình. */
function sanitizeSteps(steps: unknown): GuideStep[] | undefined {
  if (!Array.isArray(steps)) return undefined
  const ok = steps.filter(
    (s): s is GuideStep =>
      !!s &&
      typeof s === 'object' &&
      typeof (s as GuideStep).target === 'string' &&
      isGuideTargetId((s as GuideStep).target) &&
      typeof (s as GuideStep).title === 'string' &&
      typeof (s as GuideStep).body === 'string'
  )
  return ok.length > 0 ? ok : undefined
}

/** Lịch sử chat lưu `sessionStorage` (mất khi đóng tab), tối đa 20 tin; không lưu trên máy chủ. */
export function loadChat(owner?: string): ChatMessage[] {
  try {
    const storedOwner = sessionStorage.getItem(CHAT_OWNER_KEY)
    if (owner !== undefined && storedOwner !== null && storedOwner !== owner) {
      clearChat()
      return []
    }
    const raw = sessionStorage.getItem(CHAT_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (m): m is ChatMessage =>
          !!m &&
          typeof m === 'object' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          typeof m.id === 'string'
      )
      .slice(-CHAT_MAX_MESSAGES)
      .map(({ steps, ...m }) => {
        const clean = sanitizeSteps(steps)
        return clean ? { ...m, steps: clean } : m
      })
  } catch {
    return []
  }
}

export function saveChat(messages: ChatMessage[], owner?: string): void {
  try {
    if (messages.length === 0) sessionStorage.removeItem(CHAT_STORAGE_KEY)
    else {
      sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-CHAT_MAX_MESSAGES)))
      if (owner !== undefined) sessionStorage.setItem(CHAT_OWNER_KEY, owner)
    }
  } catch {
    /* sessionStorage đầy hoặc bị chặn: bỏ qua */
  }
}
