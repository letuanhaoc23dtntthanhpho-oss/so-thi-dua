import { GoogleGenAI } from '@google/genai'
import { AI_TIMEOUT_MS, aiFailed, withAiTimeout } from './errors'
import {
  SCORING_SYSTEM_PROMPT,
  buildScoringPrompt,
  parseAiScoringJson,
  scoringJsonSchema
} from './prompt'
import type { AiClient } from './types'

export type GeminiRequest = {
  model: string
  contents: [
    {
      role: 'user'
      parts: Array<{ inlineData: { mimeType: 'image/jpeg'; data: string } } | { text: string }>
    }
  ]
  config: {
    systemInstruction: string
    responseMimeType: 'application/json'
    responseJsonSchema: object
    abortSignal: AbortSignal
  }
}

export type GeminiSend = (req: GeminiRequest) => Promise<{ text: string | undefined }>

export function createGeminiAiClient(o: {
  apiKey: string
  model: string
  timeoutMs?: number
  send?: GeminiSend
}): AiClient {
  const send: GeminiSend =
    o.send ??
    (async (req) => {
      const genai = new GoogleGenAI({ apiKey: o.apiKey })
      return genai.models.generateContent(req)
    })
  return {
    async scoreImages(input) {
      const text = await withAiTimeout(async (signal) => {
        const res = await send({
          model: o.model,
          contents: [
            {
              role: 'user',
              parts: [
                ...input.imagesBase64.map((data) => ({
                  inlineData: { mimeType: 'image/jpeg' as const, data }
                })),
                { text: buildScoringPrompt(input) }
              ]
            }
          ],
          config: {
            systemInstruction: SCORING_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            responseJsonSchema: scoringJsonSchema(input.criteria.map((c) => c.id)),
            abortSignal: signal
          }
        })
        return res.text
      }, o.timeoutMs ?? AI_TIMEOUT_MS)
      if (!text) throw aiFailed()
      return parseAiScoringJson(text)
    }
  }
}
