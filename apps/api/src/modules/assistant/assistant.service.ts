import {
  ASSISTANT_ANSWER_MAX,
  filterSteps,
  redactForAi,
  type AssistantChatInput,
  type AssistantReply,
  type GuideViewer
} from '@sotd/shared'
import {
  AssistantBlockedError,
  AssistantQuotaError,
  normalizeHistory,
  type AssistantModel
} from '../../lib/assistant-model'
import { HttpError } from '../../lib/http-error'
import { buildSystemPrompt } from './prompt'

export const ASSISTANT_TIMEOUT_MS = 20_000

export const BLOCKED_ANSWER =
  'Mình chưa thể trả lời câu hỏi này. Bạn thử hỏi cách khác hoặc hỏi về cách dùng web nhé.'

export type AssistantService = ReturnType<typeof createAssistantService>

const unavailable = () =>
  new HttpError(
    503,
    'assistant_unavailable',
    'Trợ lý đang bận hoặc chưa sẵn sàng, bạn thử lại sau nhé.'
  )

export function createAssistantService(deps: {
  model: AssistantModel
  knowledge: string
  timeoutMs?: number
  logger?: { warn: (obj: object, msg: string) => void }
}) {
  const { model, knowledge, logger } = deps
  const timeoutMs = deps.timeoutMs ?? ASSISTANT_TIMEOUT_MS

  async function generate(input: Parameters<AssistantModel['generate']>[0]): Promise<unknown> {
    let timer: NodeJS.Timeout | undefined
    try {
      return await Promise.race([
        model.generate(input),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('assistant_timeout')), timeoutMs)
        })
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    async chat(input: {
      message: AssistantChatInput['message']
      history: AssistantChatInput['history']
      page: string
      viewer: GuideViewer
      roleLabel: string | null
    }): Promise<AssistantReply> {
      const system = buildSystemPrompt({
        knowledge,
        viewer: input.viewer,
        roleLabel: input.roleLabel,
        page: input.page
      })
      let raw: unknown
      try {
        raw = await generate({
          system,
          history: normalizeHistory(
            input.history.map((t) => ({ role: t.role, text: redactForAi(t.text) }))
          ),
          message: redactForAi(input.message)
        })
      } catch (error) {
        if (error instanceof AssistantQuotaError) {
          throw new HttpError(
            429,
            'assistant_rate_limited',
            'Trợ lý đã hết lượt hôm nay, vui lòng thử lại sau.'
          )
        }
        if (error instanceof AssistantBlockedError) {
          return { kind: 'chat', answer: BLOCKED_ANSWER, steps: [] }
        }
        // Chỉ ghi loại lỗi, không ghi nội dung câu hỏi/câu trả lời.
        logger?.warn(
          { reason: error instanceof Error ? error.message : 'unknown' },
          'assistant model failed'
        )
        throw unavailable()
      }
      if (!raw || typeof raw !== 'object') throw unavailable()
      const r = raw as Record<string, unknown>
      const answer =
        typeof r.answer === 'string' ? r.answer.trim().slice(0, ASSISTANT_ANSWER_MAX) : ''
      if (answer === '') throw unavailable()
      const steps = filterSteps(Array.isArray(r.steps) ? r.steps : [], input.viewer)
      return { kind: steps.length > 0 ? 'guide' : 'chat', answer, steps }
    }
  }
}
