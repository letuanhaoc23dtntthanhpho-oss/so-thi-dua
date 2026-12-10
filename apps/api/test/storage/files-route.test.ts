import { beforeEach, describe, expect, it } from 'vitest'
import { signFileUrl } from '../../src/lib/storage'
import { createTestApp } from '../helpers/app'
import { anonApi } from '../helpers/http'

const KEY = 'evaluations/2026/12/x.jpg'

describe('GET /files/*', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let url: string
  const call = (u: string, headers?: Record<string, string>) =>
    ctx.app.inject({ method: 'GET', url: u, headers })

  beforeEach(async () => {
    ctx = await createTestApp()
    await ctx.storage.put(KEY, new Uint8Array(1000).fill(7), 'image/jpeg')
    url = ctx.storage.signGetUrl(KEY)
  })

  const strip = (u: string) => u.replace('/api/v1', '')

  it('trả file đã ký', async () => {
    const res = await anonApi(ctx.app).get(strip(url))
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('image/jpeg')
    expect(res.headers['cache-control']).toBe('private, max-age=600')
    expect(res.rawPayload.length).toBe(1000)
  })

  it('chữ ký sai / exp đổi / thiếu sig ⇒ 403', async () => {
    const u = new URL(url, 'http://x')
    const sig = u.searchParams.get('sig')!
    const exp = Number(u.searchParams.get('exp'))
    const flipped = sig.slice(0, -1) + (sig.endsWith('0') ? '1' : '0')
    for (const q of [`exp=${exp}&sig=${flipped}`, `exp=${exp + 1}&sig=${sig}`, `exp=${exp}`]) {
      const res = await call(`/api/v1/files/${KEY}?${q}`)
      expect(res.statusCode).toBe(403)
      expect(res.json().error.code).toBe('invalid_signature')
    }
  })

  it('hết hạn sau 600 giây', async () => {
    ctx.clock.advance(600_000)
    expect((await call(url)).statusCode).toBe(200)
    ctx.clock.advance(1_000)
    const res = await call(url)
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('invalid_signature')
  })

  it('khóa hợp lệ chưa có file ⇒ 404', async () => {
    const exp = Math.floor(ctx.clock.now().getTime() / 1000) + 600
    const u = signFileUrl(
      'test-file-url-secret-0123456789abcdef',
      'evaluations/2026/12/none.jpg',
      exp
    )
    expect((await call(u)).statusCode).toBe(404)
  })

  it('Range', async () => {
    const r1 = await call(url, { range: 'bytes=0-99' })
    expect(r1.statusCode).toBe(206)
    expect(r1.headers['content-range']).toBe('bytes 0-99/1000')
    expect(r1.rawPayload.length).toBe(100)
    const r2 = await call(url, { range: 'bytes=990-' })
    expect(r2.statusCode).toBe(206)
    expect(r2.rawPayload.length).toBe(10)
    const r3 = await call(url, { range: 'bytes=2000-3000' })
    expect(r3.statusCode).toBe(416)
    expect(r3.headers['content-range']).toBe('bytes */1000')
  })

  it('đường dẫn dò thư mục không bao giờ 200', async () => {
    const u = new URL(url, 'http://x')
    const res = await call(`/api/v1/files/a/..%2F..%2Fetc%2Fpasswd${u.search}`)
    expect([403, 404]).toContain(res.statusCode)
  })

  it('downloadName ⇒ Content-Disposition', async () => {
    const res = await call(ctx.storage.signGetUrl(KEY, { downloadName: 'Bài tập 1.pdf' }))
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toContain(
      "filename*=UTF-8''B%C3%A0i%20t%E1%BA%ADp%201.pdf"
    )
  })

  it('đổi tên tải về (name) làm chữ ký sai ⇒ 403', async () => {
    const u = ctx.storage.signGetUrl(KEY, { downloadName: 'a.pdf' })
    expect((await call(u)).statusCode).toBe(200)
    expect((await call(u.replace('name=a.pdf', 'name=b.pdf'))).statusCode).toBe(403)
    expect((await call(u.replace(/&name=.*/, ''))).statusCode).toBe(403)
    expect((await call(url + '&name=x.pdf')).statusCode).toBe(403)
  })
})
