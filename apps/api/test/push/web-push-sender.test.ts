import { describe, expect, it } from 'vitest'
import { createWebPushSender, type WebPushOptions } from '../../src/lib/push/web-push'

const target = { endpoint: 'https://push.example.test/e', keys: { p256dh: 'a', auth: 'b' } }

function make(send: (t: unknown, p: string, o: WebPushOptions) => Promise<unknown>) {
  return createWebPushSender({ publicKey: 'P', privateKey: 'K', subject: 'mailto:a@b.vn', send })
}

describe('createWebPushSender', () => {
  it('resolve ⇒ sent, truyền đúng tùy chọn', async () => {
    const calls: { t: unknown; p: string; o: WebPushOptions }[] = []
    const s = make(async (t, p, o) => {
      calls.push({ t, p, o })
      return {}
    })
    expect(s.enabled).toBe(true)
    expect(s.publicKey).toBe('P')
    expect(await s.send(target, '{"a":1}')).toBe('sent')
    expect(calls[0]!.p).toBe('{"a":1}')
    expect(calls[0]!.o).toEqual({
      vapidDetails: { subject: 'mailto:a@b.vn', publicKey: 'P', privateKey: 'K' },
      TTL: 86400,
      timeout: 10000,
      urgency: 'normal'
    })
  })

  it.each([
    [410, 'gone'],
    [404, 'gone'],
    [500, 'failed']
  ])('statusCode %i ⇒ %s', async (statusCode, expected) => {
    const s = make(async () => {
      throw Object.assign(new Error('x'), { statusCode })
    })
    expect(await s.send(target, 'p')).toBe(expected)
  })

  it('lỗi mạng ⇒ failed', async () => {
    const s = make(async () => {
      throw new Error('ECONNRESET')
    })
    expect(await s.send(target, 'p')).toBe('failed')
  })
})
