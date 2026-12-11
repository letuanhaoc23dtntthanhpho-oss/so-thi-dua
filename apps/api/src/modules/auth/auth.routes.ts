import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  forgotPasswordSchema,
  loginSchema,
  normalizeEmail,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema
} from '@sotd/shared'
import {
  FORGOT_PASSWORD_LIMIT,
  LOGIN_LIMIT,
  REGISTER_LIMIT,
  LOGIN_IP_LIMIT,
  NATIONAL_ID_PROBE_LIMIT,
  OTP_DAILY_WINDOW_MS,
  RESEND_OTP_LIMIT,
  RESET_PASSWORD_LIMIT,
  VERIFY_EMAIL_LIMIT,
  ipUserKey,
  ipEmailKey
} from '../../lib/rate-limits'
import type { Env } from '../../config/env'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { createWindowLimiter } from '../../lib/window-limiter'
import { requireAuth, requireUnverified, SESSION_COOKIE } from '../../plugins/auth'
import type { AuthService } from './auth.service'
import { toMe } from './me'
import { SESSION_TTL_MS } from './session.service'

export function authRoutes(deps: {
  env: Env
  auth: AuthService
  clock: Clock
}): FastifyPluginAsync {
  const { env, auth, clock } = deps
  const limiter = createWindowLimiter(clock)
  // Theo IP + email để cả trường dùng chung một IP (NAT) không chặn lẫn nhau.
  const otpDaily = async (request: {
    ip: string
    body?: unknown
    user?: { email: string } | null
  }) => {
    const raw = request.user?.email ?? (request.body as { email?: string } | undefined)?.email ?? ''
    limiter.hit(`otp|${request.ip}|${normalizeEmail(raw)}`, {
      max: env.OTP_DAILY_LIMIT,
      windowMs: OTP_DAILY_WINDOW_MS
    })
  }
  // Trần IP chỉ đếm lượt đăng nhập thất bại.
  const loginIpLimit = () => ({ ...LOGIN_IP_LIMIT, max: env.LOGIN_IP_LIMIT_MAX })
  const loginIpKey = (request: { ip: string }) => `login|${request.ip}`
  const loginIp = async (request: { ip: string }) =>
    limiter.check(loginIpKey(request), loginIpLimit())
  // Chống dò CCCD: đếm số lần 'số CCCD đã dùng' theo IP; quá trần thì lần trùng CCCD tiếp theo nhận 429
  // thay vì 409. Đăng ký hợp lệ không bị chặn (cả trường dùng chung một IP qua Wi-Fi).
  const nationalIdProbeKey = (request: { ip: string }) => `nid|${request.ip}`
  const me = async (userId: string) => toMe(await auth.loadAuthUser(userId))

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const setSession = (
      reply: { setCookie: (n: string, v: string, o: object) => unknown },
      token: string
    ) =>
      reply.setCookie(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.SESSION_COOKIE_SECURE,
        path: '/',
        maxAge: SESSION_TTL_MS / 1000
      })

    app.post(
      '/auth/register',
      {
        schema: { body: registerSchema },
        // Đếm theo IP; hook preHandler để body đã được xác thực.
        config: { rateLimit: { ...REGISTER_LIMIT, hook: 'preHandler' } },
        preHandler: [otpDaily]
      },
      async (request, reply) => {
        let result: { userId: string; token: string; mailSent: boolean }
        try {
          result = await auth.register(request.body, (err) =>
            request.log.error({ err: (err as { cause?: unknown }).cause ?? err }, 'register_mail_failed')
          )
        } catch (err) {
          if (err instanceof HttpError && err.code === 'national_id_taken') {
            // Ném 429 khi đã chạm trần; nếu chưa thì tính một lượt rồi trả 409 như cũ.
            limiter.hit(nationalIdProbeKey(request), NATIONAL_ID_PROBE_LIMIT)
          }
          throw err
        }
        const { userId, token, mailSent } = result
        setSession(reply, token)
        reply.code(201)
        return { ...(await me(userId)), mailSent }
      }
    )

    app.post(
      '/auth/verify-email',
      {
        schema: { body: verifyEmailSchema },
        config: {
          rateLimit: { ...VERIFY_EMAIL_LIMIT, hook: 'preHandler', keyGenerator: ipUserKey }
        },
        preHandler: [requireUnverified]
      },
      async (request) => {
        await auth.verifyEmail(request.user!, request.body.code)
        return me(request.user!.id)
      }
    )

    app.post(
      '/auth/resend-otp',
      {
        config: {
          rateLimit: { ...RESEND_OTP_LIMIT, hook: 'preHandler', keyGenerator: ipUserKey }
        },
        preHandler: [requireUnverified, otpDaily]
      },
      async (request, reply) => {
        await auth.resendOtp(request.user!)
        return reply.code(204).send()
      }
    )

    app.post(
      '/auth/login',
      {
        schema: { body: loginSchema },
        config: {
          rateLimit: { ...LOGIN_LIMIT, hook: 'preHandler', keyGenerator: ipEmailKey }
        },
        preHandler: [loginIp]
      },
      async (request, reply) => {
        let result: { userId: string; token: string }
        try {
          result = await auth.login(request.body.email, request.body.password)
        } catch (err) {
          limiter.add(loginIpKey(request), loginIpLimit())
          throw err
        }
        const { userId, token } = result
        setSession(reply, token)
        return me(userId)
      }
    )

    app.post(
      '/auth/password/forgot',
      {
        schema: { body: forgotPasswordSchema },
        config: {
          rateLimit: { ...FORGOT_PASSWORD_LIMIT, hook: 'preHandler', keyGenerator: ipEmailKey }
        },
        preHandler: [otpDaily]
      },
      async (request, reply) => {
        await auth.forgotPassword(request.body.email, (err) =>
          request.log.error({ err }, 'Gửi mã đặt lại mật khẩu thất bại')
        )
        return reply.code(204).send()
      }
    )

    app.post(
      '/auth/password/reset',
      {
        schema: { body: resetPasswordSchema },
        config: {
          rateLimit: { ...RESET_PASSWORD_LIMIT, hook: 'preHandler', keyGenerator: ipEmailKey }
        }
      },
      async (request, reply) => {
        await auth.resetPassword(request.body)
        return reply.code(204).send()
      }
    )

    app.post('/auth/logout', async (request, reply) => {
      if (request.sessionToken) await auth.logout(request.sessionToken)
      reply.clearCookie(SESSION_COOKIE, { path: '/' })
      return reply.code(204).send()
    })

    app.get('/auth/me', { preHandler: [requireAuth] }, async (request) => me(request.user!.id))
  }
}
