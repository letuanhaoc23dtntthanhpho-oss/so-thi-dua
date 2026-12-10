import Anthropic from '@anthropic-ai/sdk'
import { AI_TIMEOUT_MS, aiFailed, withAiTimeout } from './errors'
import {
  SCORING_SYSTEM_PROMPT,
  buildScoringPrompt,
  parseAiScoringJson,
  scoringJsonSchema
} from './prompt'
import type { AiClient } from './types'

export type ClaudeRequest = {
  model: string
  max_tokens: number
  system: string
  betas: string[]
  fallbacks: 'default'
  output_config: { effort: 'low'; format: { type: 'json_schema'; schema: Record<string, unknown> } }
  messages: Array<{
    role: 'user'
    content: Array<
      | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg'; data: string } }
      | { type: 'text'; text: string }
    >
  }>
}

export type ClaudeSend = (
  req: ClaudeRequest,
  signal: AbortSignal
) => Promise<{ stop_reason: string | null; content: Array<{ type: string; text?: string }> }>

export function createClaudeAiClient(o: {
  apiKey: string
  model: string
  timeoutMs?: number
  send?: ClaudeSend
}): AiClient {
  const timeoutMs = o.timeoutMs ?? AI_TIMEOUT_MS
  const send: ClaudeSend =
    o.send ??
    (async (req, signal) => {
      const client = new Anthropic({ apiKey: o.apiKey, maxRetries: 0 })
      return client.beta.messages.create(req as never, { signal, timeout: timeoutMs }) as never
    })
  return {
    async scoreImages(input) {
      const res = await withAiTimeout(
        (signal) =>
          send(
            {
              model: o.model,
              max_tokens: 8000,
              system: SCORING_SYSTEM_PROMPT,
              betas: ['server-side-fallback-2026-07-01'],
              fallbacks: 'default',
              output_config: {
                effort: 'low',
                format: {
                  type: 'json_schema',
                  schema: scoringJsonSchema(input.criteria.map((c) => c.id)) as Record<
                    string,
                    unknown
                  >
                }
              },
              messages: [
                {
                  role: 'user',
                  content: [
                    ...input.imagesBase64.map((data) => ({
                      type: 'image' as const,
                      source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data }
                    })),
                    { type: 'text' as const, text: buildScoringPrompt(input) }
                  ]
                }
              ]
            },
            signal
          ),
        timeoutMs
      )
      if (res.stop_reason !== 'end_turn') throw aiFailed()
      const block = res.content.find((b) => b.type === 'text' && typeof b.text === 'string')
      if (!block?.text) throw aiFailed()
      return parseAiScoringJson(block.text)
    }
  }
}
