import { Writable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createTestApp } from '../helpers/app'
import { createUser, createClass, sampleProfile } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { FakeGoogle } from '../helpers/fakes'
import { registerAndLogin } from '../helpers/auth'

const H = { 'x-app': 'sotd' }
const P = '/api/v1/auth'

describe('Google OAuth (code flow + PKCE)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let google: FakeGoogle
  let logs: string[]

  beforeEach(async () => {
    google = new FakeGoogle()
    logs = []
    const logStream = new Writable({
      write(chunk, _enc, cb) {
        logs.push(String(chunk))
        cb()
      }
    })
    ctx = await createTestApp({ google, logStream })
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  const get = (url: string, cookie?: string) =>
    ctx.app.inject({ method: 'GET', url, ...(cookie ? { headers: { cookie } } : {}) })

  /** Gọi start, trả { state, cookie } để dùng cho callback. */
  async function start(query = '', cookie?: string) {
    const res = await get(`${P}/google/start${query}`, cookie)
    expect(res.statusCode).toBe(302)
    const loc = new URL(res.headers.location as string)
    const oauth = res.cookies.find((c) => c.name === 'sotd_oauth')!
    return {
      res,
      loc,
      state: loc.searchParams.get('state')!,
      oauth: `sotd_oauth=${oauth.value}`,
      oauthCookie: oauth
    }
  }
  const cb = (q: string, ...cookies: string[]) =>
    get(`${P}/google/callback?${q}`, cookies.filter(Boolean).join('; ') || undefined)

  describe('providers + start', () => {
    it('providers phản ánh google bật/tắt (không cần X-App)', async () => {
      expect((await get(`${P}/providers`)).json()).toEqual({ google: true, assistant: false })
      const off = await createTestApp({ google: null })
      expect((await off.app.inject({ method: 'GET', url: `${P}/providers` })).json()).toEqual({
        google: false,
        assistant: false
      })
      const s = await off.app.inject({ method: 'GET', url: `${P}/google/start` })
      expect(s.statusCode).toBe(404)
      expect(s.json().error.code).toBe('not_found')
      await off.app.close()
    })

    it('start: 302 tới Google với PKCE, prompt=select_account, đặt cookie sotd_oauth', async () => {
      const { res, loc, oauthCookie } = await start()
      expect(loc.origin + loc.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
      expect(loc.searchParams.get('code_challenge')).toBeTruthy()
      expect(loc.searchParams.get('code_challenge_method')).toBe('S256')
      expect(loc.searchParams.get('prompt')).toBe('select_account')
      expect(loc.searchParams.get('state')).toBeTruthy()
      expect(google.lastRedirectUri).toBe(`http://localhost:5173/api/v1/auth/google/callback`)
      expect(oauthCookie).toMatchObject({
        httpOnly: true,
        sameSite: 'Lax',
        path: '/api/v1/auth/google'
      })
      expect(oauthCookie.maxAge).toBe(600)
      expect(res.headers['cache-control']).toMatch(/no-store/)
    })

    it('cookie sotd_oauth ký HMAC: sửa payload thì callback google_failed', async () => {
      const { state, oauth } = await start()
      const [payload, sig] = oauth.replace('sotd_oauth=', '').split('.')
      const forged = Buffer.from(
        JSON.stringify({ ...JSON.parse(Buffer.from(payload!, 'base64url').toString()), next: '/x' })
      ).toString('base64url')
      const res = await cb(`code=ok-code&state=${state}`, `sotd_oauth=${forged}.${sig}`)
      expect(res.headers.location).toBe('/dang-nhap?loi=google_failed')
    })
  })

  describe('callback signin', () => {
    it('state sai → google_failed; không cookie → google_failed; cookie bị xóa sau callback', async () => {
      const { oauth } = await start()
      const bad = await cb('code=ok-code&state=sai', oauth)
      expect(bad.statusCode).toBe(302)
      expect(bad.headers.location).toBe('/dang-nhap?loi=google_failed')
      expect(bad.cookies.find((c) => c.name === 'sotd_oauth')?.value).toBe('')
      const none = await cb('code=ok-code&state=x')
      expect(none.headers.location).toBe('/dang-nhap?loi=google_failed')
    })

    it('emailVerified=false → google_failed; code sai → google_failed', async () => {
      google.next = { sub: 's', email: 'a@x.vn', emailVerified: false, name: null }
      const a = await start()
      expect((await cb(`code=ok-code&state=${a.state}`, a.oauth)).headers.location).toBe(
        '/dang-nhap?loi=google_failed'
      )
      expect(await ctx.prisma.signupVerification.count()).toBe(0)
      const b = await start()
      expect((await cb(`code=bad&state=${b.state}`, b.oauth)).headers.location).toBe(
        '/dang-nhap?loi=google_failed'
      )
    })

    it('error=access_denied → google_cancelled', async () => {
      const { state, oauth } = await start()
      const res = await cb(`error=access_denied&state=${state}`, oauth)
      expect(res.headers.location).toBe('/dang-nhap?loi=google_cancelled')
      const other = await start()
      expect(
        (await cb(`error=server_error&state=${other.state}`, other.oauth)).headers.location
      ).toBe('/dang-nhap?loi=google_failed')
    })

    it('user mới → /dang-ky?moi=1 + cookie vé; ticket GOOGLE; register không mật khẩu → 201 PENDING', async () => {
      google.next = { sub: 'sub-new', email: 'Moi@Test.vn', emailVerified: true, name: 'Lò Mới' }
      const { state, oauth } = await start()
      const res = await cb(`code=ok-code&state=${state}`, oauth)
      expect(res.headers.location).toBe('/dang-ky?moi=1')
      const t = res.cookies.find((c) => c.name === 'sotd_signup')!
      expect(t).toMatchObject({ httpOnly: true, path: '/api/v1/auth' })
      const cookie = `sotd_signup=${t.value}`
      const info = await get(`${P}/signup/ticket`, cookie)
      expect(info.json()).toEqual({ email: 'moi@test.vn', via: 'GOOGLE', fullName: 'Lò Mới' })
      const cls = await createClass(ctx.prisma, '10A1')
      const reg = await ctx.app.inject({
        method: 'POST',
        url: `${P}/register`,
        headers: { ...H, cookie },
        payload: {
          fullName: 'Lò Mới',
          role: 'STUDENT',
          classId: cls.id,
          acceptPrivacy: true,
          profile: sampleProfile()
        }
      })
      expect(reg.statusCode).toBe(201)
      expect(reg.json().user).toMatchObject({
        status: 'PENDING',
        hasPassword: false,
        googleLinked: true
      })
      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'moi@test.vn' } })
      expect(u.googleSub).toBe('sub-new')
      expect(u.passwordHash).toBeNull()
    })

    it('user có sẵn (mật khẩu) → gắn googleSub, tạo phiên sid, 302 next', async () => {
      const u = await createUser(ctx.prisma, { email: 'co@test.vn' })
      google.next = { sub: 'sub-co', email: 'co@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start('?next=/diem-so')
      const res = await cb(`code=ok-code&state=${state}`, oauth)
      expect(res.headers.location).toBe('/diem-so')
      expect(res.cookies.find((c) => c.name === 'sid')?.value).toBeTruthy()
      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.id } })
      expect(row.googleSub).toBe('sub-co')
      expect(row.passwordHash).not.toBeNull()
      expect(await ctx.prisma.signupVerification.count()).toBe(0)
    })

    it('đăng nhập lần sau theo googleSub (email Google đổi vẫn vào đúng tài khoản)', async () => {
      const u = await createUser(ctx.prisma, { email: 'cu@test.vn', googleSub: 'sub-cu' })
      google.next = { sub: 'sub-cu', email: 'doi@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start()
      const res = await cb(`code=ok-code&state=${state}`, oauth)
      expect(res.headers.location).toBe('/')
      const sid = res.cookies.find((c) => c.name === 'sid')!
      const me = await get(`${P}/me`, `sid=${sid.value}`)
      expect(me.json().user.id).toBe(u.id)
    })

    it('email thuộc user đã gắn googleSub khác → google_linked_other, DB không đổi', async () => {
      const u = await createUser(ctx.prisma, { email: 'lk@test.vn', googleSub: 'sub-goc' })
      google.next = { sub: 'sub-khac', email: 'lk@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start()
      const res = await cb(`code=ok-code&state=${state}`, oauth)
      expect(res.headers.location).toBe('/dang-nhap?loi=google_linked_other')
      expect(res.cookies.find((c) => c.name === 'sid')).toBeUndefined()
      expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.id } })).googleSub).toBe(
        'sub-goc'
      )
      expect(await ctx.prisma.authSession.count()).toBe(0)
    })

    it('user bị khóa → account_locked, không phiên, không gắn googleSub', async () => {
      const u = await createUser(ctx.prisma, { email: 'kh@test.vn', lockedAt: new Date() })
      google.next = { sub: 'sub-kh', email: 'kh@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start()
      const res = await cb(`code=ok-code&state=${state}`, oauth)
      expect(res.headers.location).toBe('/dang-nhap?loi=account_locked')
      expect(await ctx.prisma.authSession.count()).toBe(0)
      expect(
        (await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.id } })).googleSub
      ).toBeNull()
    })

    it('HS có lớp đã xóa → class_deleted, không phiên', async () => {
      const cls = await createClass(ctx.prisma, '9A', { deletedAt: new Date() })
      await createUser(ctx.prisma, { email: 'cd@test.vn', classId: cls.id })
      google.next = { sub: 'sub-cd', email: 'cd@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start()
      const res = await cb(`code=ok-code&state=${state}`, oauth)
      expect(res.headers.location).toBe('/dang-nhap?loi=class_deleted')
      expect(await ctx.prisma.authSession.count()).toBe(0)
    })

    it('next không hợp lệ → "/"', async () => {
      await createUser(ctx.prisma, { email: 'nx@test.vn' })
      google.next = { sub: 'sub-nx', email: 'nx@test.vn', emailVerified: true, name: null }
      for (const bad of [
        '//evil.com',
        '/\\evil.com',
        'https://evil.com',
        'evil',
        '/.//evil.com',
        '/a/..//evil.com',
        '/%2e//evil.com',
        '/%2e%2e//evil.com'
      ]) {
        const { state, oauth } = await start(`?next=${encodeURIComponent(bad)}`)
        const res = await cb(`code=ok-code&state=${state}`, oauth)
        expect(res.headers.location).toBe('/')
      }
    })

    it('next hợp lệ có ký tự Unicode → 302 với Location đã percent-encode', async () => {
      await createUser(ctx.prisma, { email: 'uni@test.vn' })
      google.next = { sub: 'sub-uni', email: 'uni@test.vn', emailVerified: true, name: null }
      for (const next of ['/tim?q=Nguyễn', '/đ']) {
        const { state, oauth } = await start(`?next=${encodeURIComponent(next)}`)
        const res = await cb(`code=ok-code&state=${state}`, oauth)
        expect(res.statusCode).toBe(302)
        const loc = res.headers.location as string
        expect(loc).toMatch(/^\/[\x21-\x7e]*$/)
        expect(decodeURIComponent(loc)).toBe(next)
        expect(res.cookies.find((c) => c.name === 'sid')?.value).toBeTruthy()
      }
    })

    it('đang có phiên người khác → phiên cũ bị thay bằng phiên của người đăng nhập Google', async () => {
      const oldCookie = await registerAndLogin(ctx.app)
      const u = await createUser(ctx.prisma, { email: 'moi2@test.vn' })
      google.next = { sub: 'sub-m2', email: 'moi2@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start('', oldCookie)
      const res = await cb(`code=ok-code&state=${state}`, oauth, oldCookie)
      const sid = res.cookies.find((c) => c.name === 'sid')!
      expect((await get(`${P}/me`, `sid=${sid.value}`)).json().user.id).toBe(u.id)
      expect((await get(`${P}/me`, oldCookie)).statusCode).toBe(401)
    })
  })

  describe('callback reauth_delete', () => {
    it('đúng người → markReauth + 302 xac_nhan_xoa=1', async () => {
      const cookie = await registerAndLogin(ctx.app, { email: 'xoa@test.vn' })
      await ctx.prisma.user.update({
        where: { email: 'xoa@test.vn' },
        data: { googleSub: 'sub-xoa' }
      })
      google.next = { sub: 'sub-xoa', email: 'xoa@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start('?intent=reauth_delete', cookie)
      const res = await cb(`code=ok-code&state=${state}`, oauth, cookie)
      expect(res.headers.location).toBe('/tai-khoan/thong-tin?xac_nhan_xoa=1')
      expect((await ctx.prisma.authSession.findFirstOrThrow()).reauthAt).not.toBeNull()
    })

    it('sub khác → google_reauth_mismatch, không đặt dấu, không đổi phiên', async () => {
      const cookie = await registerAndLogin(ctx.app, { email: 'xoa2@test.vn' })
      await ctx.prisma.user.update({
        where: { email: 'xoa2@test.vn' },
        data: { googleSub: 'sub-a' }
      })
      google.next = { sub: 'sub-b', email: 'nguoi.khac@test.vn', emailVerified: true, name: null }
      const { state, oauth } = await start('?intent=reauth_delete', cookie)
      const res = await cb(`code=ok-code&state=${state}`, oauth, cookie)
      expect(res.headers.location).toBe('/tai-khoan/thong-tin?loi=google_reauth_mismatch')
      expect((await ctx.prisma.authSession.findFirstOrThrow()).reauthAt).toBeNull()
      expect(await ctx.prisma.user.count({ where: { email: 'nguoi.khac@test.vn' } })).toBe(0)
    })

    it('không có phiên → /dang-nhap?loi=google_failed; user chưa liên kết Google → mismatch', async () => {
      const a = await start('?intent=reauth_delete')
      expect((await cb(`code=ok-code&state=${a.state}`, a.oauth)).headers.location).toBe(
        '/dang-nhap?loi=google_failed'
      )
      const cookie = await registerAndLogin(ctx.app)
      const b = await start('?intent=reauth_delete', cookie)
      const res = await cb(`code=ok-code&state=${b.state}`, b.oauth, cookie)
      expect(res.headers.location).toBe('/tai-khoan/thong-tin?loi=google_reauth_mismatch')
    })

    it('hủy ở Google khi reauth → quay về /tai-khoan/thong-tin?loi=google_cancelled', async () => {
      const cookie = await registerAndLogin(ctx.app)
      const { state, oauth } = await start('?intent=reauth_delete', cookie)
      const res = await cb(`error=access_denied&state=${state}`, oauth, cookie)
      expect(res.headers.location).toBe('/tai-khoan/thong-tin?loi=google_cancelled')
    })
  })

  describe('log', () => {
    it('log request callback không chứa query string (code/state)', async () => {
      const { state, oauth } = await start()
      await cb(`code=ok-code&state=${state}`, oauth)
      const all = logs.join('')
      expect(all).toContain('/api/v1/auth/google/callback')
      expect(all).not.toContain('ok-code')
      expect(all).not.toContain(state)
      expect(all).not.toContain('code=')
    })

    it('route khác vẫn log bình thường', async () => {
      await get(`${P}/providers?x=1`)
      expect(logs.join('')).toContain('/api/v1/auth/providers')
    })
  })
})

describe('Google OAuth: hết hạn cookie + giới hạn tần suất', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let google: FakeGoogle
  beforeEach(async () => {
    google = new FakeGoogle()
    ctx = await createTestApp({ google })
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })
  const get = (url: string, cookie?: string) =>
    ctx.app.inject({ method: 'GET', url, ...(cookie ? { headers: { cookie } } : {}) })

  it('cookie sotd_oauth quá 10 phút → google_failed, không tạo phiên', async () => {
    const s = await get(`${P}/google/start`)
    const loc = new URL(s.headers.location as string)
    const oauth = s.cookies.find((c) => c.name === 'sotd_oauth')!
    ctx.clock.advance(10 * 60_000 + 1000)
    const res = await get(
      `${P}/google/callback?code=ok-code&state=${loc.searchParams.get('state')}`,
      `sotd_oauth=${oauth.value}`
    )
    expect(res.headers.location).toBe('/dang-nhap?loi=google_failed')
    expect(await ctx.prisma.authSession.count()).toBe(0)
  })

  describe('giới hạn theo IP', () => {
    let limited: Awaited<ReturnType<typeof createTestApp>>
    beforeEach(async () => {
      limited = await createTestApp({
        google,
        env: { ...loadEnv(), GOOGLE_OAUTH_LIMIT_MAX: 3 }
      })
    })
    afterEach(async () => {
      await limited.app.close()
    })
    const lget = (url: string) => limited.app.inject({ method: 'GET', url })

    it('start: vượt trần → 302 về /dang-nhap?loi=google_rate_limited', async () => {
      for (let i = 0; i < 3; i++) expect((await lget(`${P}/google/start`)).statusCode).toBe(302)
      const r = await lget(`${P}/google/start`)
      expect(r.statusCode).toBe(302)
      expect(r.headers.location).toBe('/dang-nhap?loi=google_rate_limited')
    })

    it('callback: vượt trần → 302 về /dang-nhap?loi=google_rate_limited', async () => {
      for (let i = 0; i < 3; i++) {
        const r = await lget(`${P}/google/callback?code=x&state=y`)
        expect(r.headers.location).toBe('/dang-nhap?loi=google_failed')
      }
      const r = await lget(`${P}/google/callback?code=x&state=y`)
      expect(r.statusCode).toBe(302)
      expect(r.headers.location).toBe('/dang-nhap?loi=google_rate_limited')
    })

    it('hết cửa sổ 15 phút thì dùng lại được', async () => {
      for (let i = 0; i < 4; i++) await lget(`${P}/google/start`)
      limited.clock.advance(15 * 60_000 + 1000)
      expect((await lget(`${P}/google/start`)).headers.location).not.toContain('rate_limited')
    })
  })
})
