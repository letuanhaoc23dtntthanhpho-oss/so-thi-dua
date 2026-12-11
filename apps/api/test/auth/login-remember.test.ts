import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createUser, DEFAULT_PASSWORD } from '../helpers/factories'
import { resetDb } from '../helpers/db'

const H = { 'x-app': 'sotd' }
const DAY = 24 * 3600_000

describe('đăng nhập: ghi nhớ + gia hạn phiên', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeAll(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterAll(async () => {
    await ctx.app.close()
  })

  const login = (email: string, extra: object = {}) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: H,
      payload: { email, password: DEFAULT_PASSWORD, ...extra }
    })
  const setCookie = (res: { headers: Record<string, unknown> }) => String(res.headers['set-cookie'])

  it('remember:false → cookie phiên trình duyệt (không Max-Age), DB persistent=false', async () => {
    const u = await createUser(ctx.prisma)
    const res = await login(u.email, { remember: false })
    expect(res.statusCode).toBe(200)
    expect(setCookie(res)).not.toContain('Max-Age')
    const row = await ctx.prisma.authSession.findFirstOrThrow({ where: { userId: u.id } })
    expect(row.persistent).toBe(false)
  })

  it('remember bỏ trống hoặc true → Max-Age=7776000', async () => {
    const u = await createUser(ctx.prisma)
    expect(setCookie(await login(u.email))).toContain('Max-Age=7776000')
    expect(setCookie(await login(u.email, { remember: true }))).toContain('Max-Age=7776000')
  })

  it('request cần gia hạn → Set-Cookie mới cùng token; request sát sau đó thì không', async () => {
    const u = await createUser(ctx.prisma)
    const res = await login(u.email)
    const cookie = setCookie(res).split(';')[0]!
    ctx.clock.advance(2 * DAY)
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(200)
    const renewed = setCookie(me)
    expect(renewed.split(';')[0]).toBe(cookie)
    expect(renewed).toContain('Max-Age=7776000')
    const again = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie }
    })
    expect(again.headers['set-cookie']).toBeUndefined()
  })
})
