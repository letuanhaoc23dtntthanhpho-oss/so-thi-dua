import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  ROLE_LABEL,
  assistantChatSchema,
  vnDayKey,
  type AssistantReply,
  type GuideViewer
} from '@sotd/shared'
import type { Env } from '../../config/env'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { createWindowLimiter, type WindowLimit } from '../../lib/window-limiter'
import { capabilitiesOf } from '../auth/auth-user'
import { assistantAllowed, ipLimitKey } from './audience'
import type { AssistantService } from './assistant.service'

const HOUR_MS = 3_600_000
export const ASSISTANT_GUEST_LIMIT: WindowLimit = { max: 60, windowMs: HOUR_MS }
export const ASSISTANT_USER_LIMIT: WindowLimit = { max: 30, windowMs: HOUR_MS }

const limited = (message: string, cause: unknown) =>
  new HttpError(
    429,
    'assistant_rate_limited',
    message,
    cause instanceof HttpError ? cause.details : undefined
  )

export function assistantRoutes(deps: {
  env: Pick<Env, 'ASSISTANT_DAILY_LIMIT' | 'ASSISTANT_AUDIENCE'>
  clock: Clock
  /** null = trợ lý tắt. */
  assistant: AssistantService | null
}): FastifyPluginAsync {
  const { env, clock, assistant } = deps
  const limiter = createWindowLimiter(clock)

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.post('/assistant/chat', { schema: { body: assistantChatSchema } }, async (request) => {
      if (!assistant) {
        throw new HttpError(404, 'assistant_disabled', 'Trợ lý chưa được bật trên máy chủ này')
      }
      if (!assistantAllowed(env.ASSISTANT_AUDIENCE, request.user)) {
        throw new HttpError(
          403,
          'assistant_forbidden',
          'Trợ lý hiện chỉ dành cho giáo viên và cán bộ nhà trường (đã đăng nhập).'
        )
      }
      const user =
        request.user && request.user.lockedAt === null && request.user.deletedAt === null
          ? request.user
          : null
      const personKey = user
        ? `assistant|user|${user.id}`
        : `assistant|ip|${ipLimitKey(request.ip)}`
      const personLimit = user ? ASSISTANT_USER_LIMIT : ASSISTANT_GUEST_LIMIT
      const dayKey = `assistant|day|${vnDayKey(clock.now())}`
      const dayLimit: WindowLimit = { max: env.ASSISTANT_DAILY_LIMIT, windowMs: 24 * HOUR_MS }
      // Khách còn bị trần riêng trong ngày (30% trần chung) để khách ẩn danh không ăn hết hạn mức.
      const guestDayKey = `assistant|guestday|${vnDayKey(clock.now())}`
      const guestDayLimit: WindowLimit = {
        max: Math.max(1, Math.floor(env.ASSISTANT_DAILY_LIMIT * 0.3)),
        windowMs: 24 * HOUR_MS
      }
      try {
        limiter.check(personKey, personLimit)
      } catch (e) {
        throw limited('Bạn đã hỏi nhiều quá, hãy nghỉ một lát rồi hỏi tiếp nhé.', e)
      }
      if (!user) {
        try {
          limiter.check(guestDayKey, guestDayLimit)
        } catch (e) {
          throw limited('Hôm nay trợ lý đã hết lượt trả lời, bạn quay lại vào ngày mai nhé.', e)
        }
      }
      try {
        limiter.check(dayKey, dayLimit)
      } catch (e) {
        throw limited('Hôm nay trợ lý đã hết lượt trả lời, bạn quay lại vào ngày mai nhé.', e)
      }
      // Tính lượt trước khi gọi mô hình để lỗi/chậm cũng không vượt hạn mức miễn phí.
      limiter.add(personKey, personLimit)
      limiter.add(dayKey, dayLimit)
      if (!user) limiter.add(guestDayKey, guestDayLimit)

      const { message, history, page } = request.body
      // Log chỉ ghi độ dài, không ghi nội dung câu hỏi (riêng tư).
      request.log.info({ len: message.length }, 'assistant chat')

      const viewer: GuideViewer = user
        ? { guest: false, capabilities: user.status === 'ACTIVE' ? capabilitiesOf(user) : null }
        : { guest: true, capabilities: null }
      const reply: AssistantReply = await assistant.chat({
        message,
        history,
        page,
        viewer,
        roleLabel: user ? ROLE_LABEL[user.role] : null
      })
      return reply
    })
  }
}
