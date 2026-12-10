import { HttpError } from '../http-error'

export const AI_TIMEOUT_MS = 90_000

export function aiFailed(): HttpError {
  return new HttpError(502, 'ai_failed', 'AI chưa phân tích được ảnh. Hãy thử lại hoặc chấm tay.')
}

export function aiTimeout(): HttpError {
  return new HttpError(504, 'ai_timeout', 'AI phản hồi quá lâu. Hãy thử lại hoặc chấm tay.')
}

/**
 * Chạy `run` với AbortSignal hết hạn sau `ms`. Hết giờ ⇒ ai_timeout (kể cả khi `run`
 * không bao giờ resolve); lỗi khác ⇒ ai_failed, không lộ chi tiết SDK.
 */
export async function withAiTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms: number
): Promise<T> {
  const signal = AbortSignal.timeout(ms)
  let onAbort!: () => void
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(aiTimeout())
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([run(signal), aborted])
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (signal.aborted) throw aiTimeout()
    throw aiFailed()
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}
