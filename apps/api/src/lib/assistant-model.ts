import { GUIDE_TARGET_IDS } from '@sotd/shared'

export type AssistantTurn = { role: 'user' | 'assistant'; text: string }

/**
 * Mô hình AI của trợ lý. Trả JSON thô (`{ kind, answer, steps }`); `AssistantService` tự kiểm tra
 * và lọc. Ném lỗi khi mô hình/mạng hỏng (service đổi thành 503 `assistant_unavailable`).
 */
export interface AssistantModel {
  generate(input: { system: string; history: AssistantTurn[]; message: string }): Promise<unknown>
}

/**
 * Chuẩn hóa lịch sử trước khi gửi mô hình: gộp các lượt liên tiếp cùng vai trò, bỏ lượt assistant mở đầu
 * và lượt user cuối chưa có trả lời (lần hỏi trước bị lỗi) — Gemini từ chối hai lượt cùng vai trò liền nhau.
 */
export function normalizeHistory(history: AssistantTurn[]): AssistantTurn[] {
  const out: AssistantTurn[] = []
  for (const t of history) {
    if (out.length === 0 && t.role === 'assistant') continue
    const last = out.at(-1)
    if (last && last.role === t.role) last.text = `${last.text}\n${t.text}`
    else out.push({ ...t })
  }
  if (out.at(-1)?.role === 'user') out.pop()
  return out
}

/** Gemini báo hết hạn mức (HTTP 429 / RESOURCE_EXHAUSTED) — route đổi thành 429 `assistant_rate_limited`. */
export class AssistantQuotaError extends Error {
  constructor() {
    super('assistant_quota')
    this.name = 'AssistantQuotaError'
  }
}

/** Gemini chặn câu hỏi/câu trả lời vì an toàn — trả lời lịch sự thay vì lỗi 503. */
export class AssistantBlockedError extends Error {
  constructor() {
    super('assistant_blocked')
    this.name = 'AssistantBlockedError'
  }
}

export const GEMINI_TIMEOUT_MS = 20_000
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

/** `responseSchema` (tập con OpenAPI của Gemini): ép đầu ra đúng hình dạng; `target` chỉ nhận id catalog. */
export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    kind: { type: 'STRING', enum: ['chat', 'guide'] },
    answer: { type: 'STRING' },
    steps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          target: { type: 'STRING', enum: [...GUIDE_TARGET_IDS] },
          text: { type: 'STRING' },
          title: { type: 'STRING' },
          body: { type: 'STRING' }
        },
        required: ['target', 'title', 'body']
      }
    }
  },
  required: ['kind', 'answer', 'steps']
} as const

/**
 * Gemini qua REST (không thêm thư viện). Không có khóa ⇒ `null` (trợ lý tắt). Thông điệp lỗi
 * không chứa thân phản hồi/khóa để log không lộ dữ liệu.
 */
export function createGeminiModel(
  env: { GEMINI_API_KEY?: string; GEMINI_MODEL: string },
  fetchImpl: typeof fetch = fetch
): AssistantModel | null {
  const key = env.GEMINI_API_KEY
  if (!key) return null
  const url = `${GEMINI_BASE}/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`
  return {
    async generate({ system, history, message }) {
      // Gemini cần lượt đầu của `contents` là người dùng.
      const turns = normalizeHistory(history)
      const contents = [
        ...turns.map((t) => ({
          role: t.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: t.text }]
        })),
        { role: 'user', parts: [{ text: message }] }
      ]
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: GEMINI_RESPONSE_SCHEMA,
            temperature: 0.3
          }
        }),
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS)
      })
      if (!res.ok) {
        if (res.status === 429) throw new AssistantQuotaError()
        const status = await res
          .json()
          .then((b: { error?: { status?: unknown } }) => b?.error?.status)
          .catch(() => undefined)
        if (status === 'RESOURCE_EXHAUSTED') throw new AssistantQuotaError()
        throw new Error(`gemini_http_${res.status}`)
      }
      const data = (await res.json()) as {
        promptFeedback?: { blockReason?: unknown }
        candidates?: {
          finishReason?: unknown
          content?: { parts?: { text?: unknown }[] }
        }[]
      }
      const candidate = data.candidates?.[0]
      if (
        data.promptFeedback?.blockReason ||
        !candidate ||
        candidate.finishReason === 'SAFETY' ||
        candidate.finishReason === 'PROHIBITED_CONTENT'
      ) {
        throw new AssistantBlockedError()
      }
      const text = candidate.content?.parts?.[0]?.text
      if (typeof text !== 'string') throw new Error('gemini_empty')
      return JSON.parse(text) as unknown
    }
  }
}
