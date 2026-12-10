import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import {
  createAiClient,
  createClaudeAiClient,
  createGeminiAiClient,
  FakeAiClient,
  CHILD_SAFETY_VI,
  aiTimeout,
  type ClaudeRequest,
  type GeminiRequest
} from '../../src/lib/ai'
import { createTestApp } from '../helpers/app'

const criteria = [
  { id: 'a', name: 'Vệ sinh', maxScore: 5 },
  { id: 'b', name: 'Nề nếp', maxScore: 10 }
]
const input = { tabLabel: 'Lớp học', targetName: '10A1', criteria, imagesBase64: ['AAA', 'BBB'] }
const goodJson = '{"items":[{"criterion_id":"a","violated":true,"score":2,"note":"Rác"}]}'
const goodItems = [{ criterion_id: 'a', violated: true, score: 2, note: 'Rác' }]

describe('FakeAiClient / createAiClient', () => {
  it('fake mặc định, queue, lỗi', async () => {
    const ai = createAiClient({ ...loadEnv(), AI_PROVIDER: 'fake' })
    expect(ai).toBeInstanceOf(FakeAiClient)
    const fake = new FakeAiClient()
    expect(await fake.scoreImages(input)).toEqual([
      { criterion_id: 'a', violated: true, score: 2.5, note: 'Mẫu: có vi phạm (AI giả lập)' },
      { criterion_id: 'b', violated: false, score: 10, note: '' }
    ])
    fake.queue(goodItems)
    expect(await fake.scoreImages(input)).toEqual(goodItems)
    fake.queue(aiTimeout())
    await expect(fake.scoreImages(input)).rejects.toMatchObject({ code: 'ai_timeout' })
    expect(fake.calls[0]!.criteria).toEqual(criteria)
  })
  it('createTestApp trả ai', async () => {
    const { ai, app } = await createTestApp()
    expect(ai).toBeInstanceOf(FakeAiClient)
    await app.close()
  })
})

describe('Gemini', () => {
  const make = (
    send: (r: GeminiRequest) => Promise<{ text: string | undefined }>,
    timeoutMs?: number
  ) => createGeminiAiClient({ apiKey: 'k', model: 'm1', send, timeoutMs })
  it('dựng request và parse', async () => {
    let req!: GeminiRequest
    const ai = make(async (r) => {
      req = r
      return { text: goodJson }
    })
    expect(await ai.scoreImages(input)).toEqual(goodItems)
    expect(req.model).toBe('m1')
    expect(req.config.systemInstruction).toContain(CHILD_SAFETY_VI)
    expect(req.config.responseMimeType).toBe('application/json')
    const schema = req.config.responseJsonSchema as {
      properties: { items: { items: { properties: { criterion_id: { enum: string[] } } } } }
    }
    expect(schema.properties.items.items.properties.criterion_id.enum).toEqual(['a', 'b'])
    const parts = req.contents[0].parts as unknown[]
    expect(parts).toHaveLength(3)
    expect(parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'AAA' } })
    expect(parts[1]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'BBB' } })
    expect(parts[2]).toMatchObject({ text: expect.stringContaining('Vệ sinh') })
    expect(parts[2]).toMatchObject({ text: expect.stringContaining('tối đa 5') })
  })
  it('kết quả xấu ⇒ ai_failed', async () => {
    for (const text of ['không phải json', '{"items":[{"criterion_id":"a"}]}', undefined]) {
      await expect(make(async () => ({ text })).scoreImages(input)).rejects.toMatchObject({
        status: 502,
        code: 'ai_failed'
      })
    }
  })
  it('lỗi SDK không lộ chi tiết', async () => {
    const err = await make(async () => {
      throw new Error('500 from Google')
    })
      .scoreImages(input)
      .catch((e) => e)
    expect(err).toMatchObject({ status: 502, code: 'ai_failed' })
    expect(err.message).not.toContain('Google')
  })
  it('timeout', async () => {
    await expect(make(() => new Promise(() => {}), 50).scoreImages(input)).rejects.toMatchObject({
      status: 504,
      code: 'ai_timeout'
    })
  })
})

describe('Claude', () => {
  type Res = { stop_reason: string | null; content: Array<{ type: string; text?: string }> }
  const make = (send: (r: ClaudeRequest, s: AbortSignal) => Promise<Res>, timeoutMs?: number) =>
    createClaudeAiClient({ apiKey: 'k', model: 'claude-sonnet-5-5', send, timeoutMs })
  const ok: Res = { stop_reason: 'end_turn', content: [{ type: 'text', text: goodJson }] }
  it('dựng request và parse', async () => {
    let req!: ClaudeRequest
    const ai = make(async (r) => {
      req = r
      return ok
    })
    expect(await ai.scoreImages(input)).toEqual(goodItems)
    expect(req.system).toContain(CHILD_SAFETY_VI)
    expect(req.output_config.format.type).toBe('json_schema')
    expect(req.fallbacks).toBe('default')
    const content = req.messages[0]!.content as unknown[]
    expect(content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: 'AAA' }
    })
    expect(content.at(-1)).toMatchObject({ type: 'text' })
  })
  it('refusal / max_tokens / không có text ⇒ ai_failed', async () => {
    for (const r of [
      { stop_reason: 'refusal', content: [] },
      { stop_reason: 'max_tokens', content: [{ type: 'text', text: goodJson }] },
      { stop_reason: 'end_turn', content: [] }
    ]) {
      await expect(make(async () => r).scoreImages(input)).rejects.toMatchObject({
        code: 'ai_failed'
      })
    }
  })
  it('timeout', async () => {
    await expect(make(() => new Promise(() => {}), 50).scoreImages(input)).rejects.toMatchObject({
      status: 504,
      code: 'ai_timeout'
    })
  })
})
