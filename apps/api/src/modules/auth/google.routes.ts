import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify'
import { normalizeEmail } from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import type { Env } from '../../config/env'
import type { Clock } from '../../lib/clock'
import type { GoogleOAuth } from '../../lib/google-oauth'
import { HttpError } from '../../lib/http-error'
import { createWindowLimiter } from '../../lib/window-limiter'
import type { PrismaClient } from '../../lib/prisma'
import { GOOGLE_OAUTH_LIMIT } from '../../lib/rate-limits'
import { SESSION_COOKIE } from '../../plugins/auth'
import { loadAuthUser } from './auth-user'
import { SESSION_TTL_MS, type SessionService } from './session.service'
import { SIGNUP_COOKIE, signupCookieOptions, type SignupService } from './signup.service'

export const OAUTH_COOKIE = 'sotd_oauth'
export const OAUTH_COOKIE_PATH = '/api/v1/auth/google'
export const OAUTH_TTL_MS = 10 * 60_000
export const GOOGLE_CALLBACK_PATH = '/api/v1/auth/google/callback'

type Intent = 'signin' | 'reauth_delete'
type OauthPayload = {
  state: string
  nonce: string
  verifier: string
  next: string
  intent: Intent
  exp: number
}

/** `next` chỉ được là đường dẫn nội bộ: bắt đầu bằng `/`, không `//`, không `\`. */
export function safeNext(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 500) return '/'
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/'
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i)
    if (c < 0x20 || c === 0x7f) return '/'
  }
  // Chuẩn hóa (percent-encode ký tự ngoài ASCII) để ghi được vào header Location.
  try {
    const u = new URL(raw, 'http://x')
    if (u.origin !== 'http://x') return '/'
    const out = u.pathname + u.search + u.hash
    // Chuẩn hóa dot-segment có thể tạo ra '//' hoặc '\\': kiểm lại trên KẾT QUẢ.
    if (!out.startsWith('/') || out.startsWith('//') || out.includes('\\')) return '/'
    return out
  } catch {
    return '/'
  }
}

const b64 = (b: Buffer): string => b.toString('base64url')
const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return (
    x.length === y.length && timingSafeEqual(x as unknown as Uint8Array, y as unknown as Uint8Array)
  )
}

export function googleRoutes(deps: {
  env: Env
  prisma: PrismaClient
  clock: Clock
  sessions: SessionService
  signup: SignupService
  google: GoogleOAuth | null
}): FastifyPluginAsync {
  const { env, prisma, clock, sessions, signup, google } = deps
  const redirectUri = env.APP_ORIGIN.replace(/\/+$/, '') + GOOGLE_CALLBACK_PATH
  const sign = (payload: string): string =>
    b64(createHmac('sha256', env.OTP_SECRET).update(`oauth|${payload}`).digest())

  const seal = (p: OauthPayload): string => {
    const payload = b64(Buffer.from(JSON.stringify(p)))
    return `${payload}.${sign(payload)}`
  }
  const unseal = (raw: string | undefined): OauthPayload | null => {
    if (!raw) return null
    const [payload, sig, extra] = raw.split('.')
    if (!payload || !sig || extra !== undefined || !safeEqual(sig, sign(payload))) return null
    try {
      const p = JSON.parse(Buffer.from(payload, 'base64url').toString()) as OauthPayload
      if (
        typeof p.state !== 'string' ||
        typeof p.nonce !== 'string' ||
        typeof p.verifier !== 'string' ||
        typeof p.exp !== 'number' ||
        (p.intent !== 'signin' && p.intent !== 'reauth_delete')
      ) {
        return null
      }
      if (p.exp <= clock.now().getTime()) return null
      return { ...p, next: safeNext(p.next) }
    } catch {
      return null
    }
  }

  return async (app) => {
    app.get('/auth/providers', async () => ({ google: google != null }))

    if (!google) {
      app.get('/auth/google/start', async () => {
        throw new HttpError(404, 'not_found', 'Không tìm thấy')
      })
      app.get('/auth/google/callback', async () => {
        throw new HttpError(404, 'not_found', 'Không tìm thấy')
      })
      return
    }

    const noStore = (reply: FastifyReply) => reply.header('cache-control', 'no-store')

    // Vượt trần → chuyển về trang đăng nhập với mã lỗi (không trả JSON cho người dùng cuối).
    const limiter = createWindowLimiter(clock)
    const limit = { ...GOOGLE_OAUTH_LIMIT, max: env.GOOGLE_OAUTH_LIMIT_MAX }
    const ipLimit =
      (route: 'start' | 'callback') => async (request: FastifyRequest, reply: FastifyReply) => {
        try {
          limiter.hit(`google|${route}|${request.ip}`, limit)
        } catch (err) {
          if (err instanceof HttpError && err.status === 429) {
            noStore(reply)
            return reply.redirect('/dang-nhap?loi=google_rate_limited', 302)
          }
          throw err
        }
      }

    app.get('/auth/google/start', { preHandler: ipLimit('start') }, async (request, reply) => {
      const q = request.query as Record<string, unknown>
      const intent: Intent = q.intent === 'reauth_delete' ? 'reauth_delete' : 'signin'
      const state = b64(randomBytes(24))
      const nonce = b64(randomBytes(24))
      const verifier = b64(randomBytes(32))
      const codeChallenge = b64(createHash('sha256').update(verifier).digest())
      const cookie = seal({
        state,
        nonce,
        verifier,
        next: safeNext(q.next),
        intent,
        exp: clock.now().getTime() + OAUTH_TTL_MS
      })
      reply.setCookie(OAUTH_COOKIE, cookie, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.SESSION_COOKIE_SECURE,
        path: OAUTH_COOKIE_PATH,
        maxAge: OAUTH_TTL_MS / 1000
      })
      noStore(reply)
      return reply.redirect(google.authUrl({ state, nonce, codeChallenge, redirectUri }), 302)
    })

    const failureUrl = (code: string, intent: Intent | null): string =>
      intent === 'reauth_delete' ? `/tai-khoan/thong-tin?loi=${code}` : `/dang-nhap?loi=${code}`

    app.get(
      '/auth/google/callback',
      { preHandler: ipLimit('callback') },
      async (request: FastifyRequest, reply: FastifyReply) => {
        noStore(reply)
        reply.clearCookie(OAUTH_COOKIE, { path: OAUTH_COOKIE_PATH })
        const go = (url: string) => reply.redirect(url, 302)
        const q = request.query as Record<string, unknown>
        const str = (v: unknown): string => (typeof v === 'string' ? v : '')
        const oauth = unseal(request.cookies[OAUTH_COOKIE])
        if (!oauth) return go(failureUrl('google_failed', null))
        const fail = (code: string) => {
          // Đang xác nhận xóa mà không có phiên thì không có trang tài khoản để quay về.
          const intent = oauth.intent === 'reauth_delete' && request.user ? oauth.intent : 'signin'
          return go(failureUrl(code, intent))
        }
        if (!safeEqual(str(q.state), oauth.state)) return fail('google_failed')
        if (str(q.error)) {
          return fail(str(q.error) === 'access_denied' ? 'google_cancelled' : 'google_failed')
        }
        const code = str(q.code)
        if (!code) return fail('google_failed')
        if (oauth.intent === 'reauth_delete' && (!request.user || !request.sessionToken)) {
          return fail('google_failed')
        }

        let identity
        try {
          identity = await google.exchange({
            code,
            codeVerifier: oauth.verifier,
            redirectUri,
            nonce: oauth.nonce
          })
        } catch (err) {
          request.log.warn({ err: (err as Error).message }, 'Google exchange thất bại')
          return fail('google_failed')
        }
        if (!identity.emailVerified || !identity.sub || !identity.email)
          return fail('google_failed')

        if (oauth.intent === 'reauth_delete') {
          const row = await prisma.user.findUnique({
            where: { id: request.user!.id },
            select: { googleSub: true }
          })
          if (!row?.googleSub || row.googleSub !== identity.sub) {
            return go('/tai-khoan/thong-tin?loi=google_reauth_mismatch')
          }
          await sessions.markReauth(request.sessionToken!)
          return go('/tai-khoan/thong-tin?xac_nhan_xoa=1')
        }

        const email = normalizeEmail(identity.email)
        const bySub = await prisma.user.findUnique({
          where: { googleSub: identity.sub },
          select: { id: true, googleSub: true }
        })
        const user =
          bySub ??
          (await prisma.user.findUnique({
            where: { email },
            select: { id: true, googleSub: true }
          }))

        if (!user) {
          const { ticket } = await signup.createGoogleTicket({
            email,
            sub: identity.sub,
            name: identity.name
          })
          reply.setCookie(SIGNUP_COOKIE, ticket, signupCookieOptions(env))
          return go('/dang-ky?moi=1')
        }
        if (user.googleSub && user.googleSub !== identity.sub) return fail('google_linked_other')

        const ctx = await loadAuthUser(prisma, user.id)
        if (!ctx) return fail('google_failed')
        if (ctx.lockedAt) return fail('account_locked')
        if (ctx.role === 'STUDENT' && ctx.classDeleted) return fail('class_deleted')

        if (!user.googleSub) {
          try {
            const linked = await prisma.user.updateMany({
              where: { id: user.id, googleSub: null },
              data: { googleSub: identity.sub }
            })
            if (linked.count !== 1) return fail('google_linked_other')
          } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
              return fail('google_linked_other')
            }
            throw e
          }
        }

        // Máy dùng chung: phiên của người khác (nếu có) bị thay bằng phiên của người vừa đăng nhập.
        if (request.sessionToken) await sessions.revoke(request.sessionToken)
        const token = await sessions.create(user.id)
        reply.setCookie(SESSION_COOKIE, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: env.SESSION_COOKIE_SECURE,
          path: '/',
          maxAge: SESSION_TTL_MS / 1000
        })
        return go(oauth.next)
      }
    )
  }
}
