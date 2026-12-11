import { useMutation } from '@tanstack/react-query'
import type { AssistantChatInput, AssistantReply } from '@sotd/shared'
import { apiFetch } from '../api/client'

/** `POST /assistant/chat` — không cần đăng nhập; lỗi 429/503 mang thông điệp tiếng Việt thân thiện. */
export function useAssistantChat() {
  return useMutation({
    mutationFn: (input: AssistantChatInput) =>
      apiFetch<AssistantReply>('/assistant/chat', { method: 'POST', body: input })
  })
}
