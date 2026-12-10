import type { Env } from '../../config/env'
import { createClaudeAiClient } from './claude'
import { FakeAiClient } from './fake'
import { createGeminiAiClient } from './gemini'
import type { AiClient } from './types'

export * from './types'
export * from './errors'
export * from './prompt'
export { FakeAiClient } from './fake'
export { createGeminiAiClient, type GeminiRequest, type GeminiSend } from './gemini'
export { createClaudeAiClient, type ClaudeRequest, type ClaudeSend } from './claude'

export function createAiClient(env: Env): AiClient {
  switch (env.AI_PROVIDER) {
    case 'gemini':
      return createGeminiAiClient({ apiKey: env.GEMINI_API_KEY!, model: env.GEMINI_MODEL })
    case 'claude':
      return createClaudeAiClient({ apiKey: env.ANTHROPIC_API_KEY!, model: env.ANTHROPIC_MODEL })
    default:
      return new FakeAiClient()
  }
}
