import { describe, expect, it, vi } from 'vitest'
import {
  AssistantBlockedError,
  AssistantQuotaError,
  createGeminiModel,
  normalizeHistory
} from '../../src/lib/assistant-model'
import { createAssistantService } from '../../src/modules/assistant/assistant.service'
import { FakeAssistant } from '../helpers/fakes'

const ENV = { GEMINI_API_KEY: 'test-key-123', GEMINI_MODEL: 'gemini-flash-latest' }
const input = {
  system: 'SYS',
  history: [
    { role: 'assistant' as const, text: 'chào' },
    { role: 'user' as const, text: 'hỏi 1' },
    { role: 'assistant' as const, text: 'đáp 1' }
  ],
  message: 'hỏi 2'
}
const okResponse = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  })

describe('createGeminiModel', () => {
  it('null khi không có khóa', () => {
    expect(createGeminiModel({ GEMINI_API_KEY: undefined, GEMINI_MODEL: 'm' })).toBeNull()
  })

  it('gọi đúng URL, header, body; đọc JSON từ candidates[0]', async () => {
    const fetchMock = vi.fn(async () => okResponse('{"kind":"chat","answer":"ok","steps":[]}'))
    const model = createGeminiModel(ENV, fetchMock as unknown as typeof fetch)!
    const out = await model.generate(input)
    expect(out).toEqual({ kind: 'chat', answer: 'ok', steps: [] })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent'
    )
    expect(init.method).toBe('POST')
    const headers = init.headers as Record<string, string>
    expect(headers['x-goog-api-key']).toBe('test-key-123')
    expect(url).not.toContain('test-key-123')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    const body = JSON.parse(init.body as string)
    expect(body.systemInstruction.parts[0].text).toBe('SYS')
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(body.generationConfig.temperature).toBe(0.3)
    expect(body.generationConfig.responseSchema.properties.steps).toBeDefined()
    // Bỏ lượt assistant mở đầu; vai trò assistant → model; câu hỏi mới ở cuối.
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(['user', 'model', 'user'])
    expect(body.contents.at(-1).parts[0].text).toBe('hỏi 2')
  })

  it('lỗi HTTP, thiếu nội dung hoặc JSON hỏng → ném lỗi (không lộ khóa)', async () => {
    const bad = (res: Response) =>
      createGeminiModel(ENV, (async () => res) as unknown as typeof fetch)!.generate(input)
    await expect(bad(new Response('{"candidates":[]}', { status: 200 }))).rejects.toThrow()
    await expect(bad(okResponse('không phải json'))).rejects.toThrow()
    try {
      await bad(new Response('quota test-key-123', { status: 500 }))
    } catch (e) {
      expect(String(e)).not.toContain('test-key-123')
    }
  })
})

describe('createGeminiModel: hạn mức và chặn an toàn', () => {
  const run = (res: Response) =>
    createGeminiModel(ENV, (async () => res) as unknown as typeof fetch)!.generate(input)

  it('HTTP 429 → AssistantQuotaError', async () => {
    await expect(run(new Response('quota test-key-123', { status: 429 }))).rejects.toBeInstanceOf(
      AssistantQuotaError
    )
  })

  it('RESOURCE_EXHAUSTED trong thân lỗi → AssistantQuotaError', async () => {
    const body = JSON.stringify({ error: { code: 400, status: 'RESOURCE_EXHAUSTED' } })
    await expect(run(new Response(body, { status: 400 }))).rejects.toBeInstanceOf(
      AssistantQuotaError
    )
  })

  it('không có candidates, finishReason SAFETY hoặc promptFeedback.blockReason → AssistantBlockedError', async () => {
    const json = (o: object) => new Response(JSON.stringify(o), { status: 200 })
    await expect(run(json({ candidates: [] }))).rejects.toBeInstanceOf(AssistantBlockedError)
    await expect(run(json({}))).rejects.toBeInstanceOf(AssistantBlockedError)
    await expect(run(json({ candidates: [{ finishReason: 'SAFETY' }] }))).rejects.toBeInstanceOf(
      AssistantBlockedError
    )
    await expect(run(json({ promptFeedback: { blockReason: 'SAFETY' } }))).rejects.toBeInstanceOf(
      AssistantBlockedError
    )
  })

  it('lỗi 500 vẫn là lỗi thường (503 ở service)', async () => {
    const e = await run(new Response('x', { status: 500 })).catch((x: unknown) => x)
    expect(e).not.toBeInstanceOf(AssistantQuotaError)
    expect(e).not.toBeInstanceOf(AssistantBlockedError)
  })
})

describe('normalizeHistory', () => {
  const t = (role: 'user' | 'assistant', text: string) => ({ role, text })
  it('gộp lượt liên tiếp cùng vai trò, bỏ assistant mở đầu và user cuối chưa có trả lời', () => {
    expect(
      normalizeHistory([
        t('assistant', 'chào'),
        t('user', 'a'),
        t('user', 'b'),
        t('assistant', 'c'),
        t('user', 'd')
      ])
    ).toEqual([t('user', 'a\nb'), t('assistant', 'c')])
    expect(normalizeHistory([])).toEqual([])
    expect(normalizeHistory([t('user', 'x')])).toEqual([])
  })

  it('Gemini nhận contents xen kẽ user/model dù lịch sử có hai lượt user liền nhau', async () => {
    const fetchMock = vi.fn(async () => okResponse('{"kind":"chat","answer":"ok","steps":[]}'))
    const model = createGeminiModel(ENV, fetchMock as unknown as typeof fetch)!
    await model.generate({
      system: 's',
      history: [t('user', 'a'), t('user', 'b'), t('assistant', 'c')],
      message: 'd'
    })
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string
    )
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(['user', 'model', 'user'])
  })

  it('service chuẩn hóa lịch sử trước khi gọi mô hình', async () => {
    const model = new FakeAssistant()
    const s = createAssistantService({ model, knowledge: '' })
    await s.chat({
      message: 'x',
      history: [t('user', 'a'), t('user', 'b')],
      page: '/',
      viewer: { guest: true, capabilities: null },
      roleLabel: null
    })
    expect(model.calls[0]!.history).toEqual([])
  })
})

describe('createAssistantService', () => {
  const svc = (model: FakeAssistant, timeoutMs?: number) =>
    createAssistantService({
      model,
      knowledge: 'KIẾN THỨC',
      ...(timeoutMs ? { timeoutMs } : {})
    })
  const chat = (s: ReturnType<typeof svc>) =>
    s.chat({
      message: 'x',
      history: [],
      page: '/',
      viewer: { guest: true, capabilities: null },
      roleLabel: null
    })

  it('quá thời gian chờ → assistant_unavailable', async () => {
    const model = new FakeAssistant()
    model.next = () => new Promise(() => undefined)
    await expect(chat(svc(model, 30))).rejects.toMatchObject({
      status: 503,
      code: 'assistant_unavailable'
    })
  })

  it('đưa knowledge vào system prompt', async () => {
    const model = new FakeAssistant()
    await chat(svc(model))
    expect(model.calls[0]!.system).toContain('KIẾN THỨC')
  })
})
