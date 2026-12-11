import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  forgotPasswordSchema,
  loginSchema,
  normalizeEmail,
  registerSchema,
  resetPasswordSchema,
  signupSendCodeSchema,
  signupVerifyCodeSchema
} from '@sotd/shared'
import {
  FORGOT_PASSWORD_LIMIT,
  LOGIN_LIMIT,
  REGISTER_LIMIT,
  LOGIN_IP_LIMIT,
  NATIONAL_ID_PROBE_LIMIT,
  OTP_DAILY_WINDOW_MS,
  RESET_PASSWORD_LIMIT,
  SIGNUP_SEND_CODE_IP_LIMIT,
  SIGNUP_SEND_CODE_LIMIT,
  VERIFY_EMAIL_LIMIT,
  ipUserKey,
  ipEmailKey
} from '../../lib/rate-limits'
import type { Env } from '../../config/env'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { createWindowLimiter } from '../../lib/window-limiter'
import { assistantAllowed, type AssistantAudience } from '../assistant/audience'
import { requireAuth, SESSION_COOKIE, setSessionCookie } from '../../plugins/auth'
import type { AuthService } from './auth.service'
import { toMe } from './me'
import {
  SIGNUP_COOKIE,
  SIGNUP_COOKIE_PATH,
  signupCookieOptions,
  signupTicketMissing,
  type SignupService
} from './signup.service'

/** `GET /auth/providers` (công khai): tính năng nào của máy chủ đang bật, để web ẩn/hiện nút. */
export function providersRoutes(deps: {
  google: boolean
  assistant: boolean
  assistantAudience: AssistantAudience
}): FastifyPluginAsync {
  return async (app) => {
    // `assistant` phụ thuộc người xem (D-123): robot chỉ hiện khi người này được phép dùng.
    app.get('/auth/providers', async (request) => ({
      google: deps.google,
      assistant: deps.assistant && assistantAllowed(deps.assistantAudience, request.user)
    }))
  }
}

export function authRoutes(deps: {
  env: Env
  auth: AuthService
  signup: SignupService
  clock: Clock
}): FastifyPluginAsync {
  const { env, auth, signup, clock } = deps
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
  // Trần gửi mã theo IP (mọi email), chạy TRƯỚC kiểm tra email_taken.
  const sendCodeIp = async (request: { ip: string }) =>
    limiter.hit(`sendcode|${request.ip}`, SIGNUP_SEND_CODE_IP_LIMIT)
  const me = async (userId: string) => toMe(await auth.loadAuthUser(userId))

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const setSession = (
      reply: { setCookie: (n: string, v: string, o: object) => unknown },
      token: string,
      persistent = true
    ) => setSessionCookie(reply, token, persistent, env.SESSION_COOKIE_SECURE)

    app.post(
      '/auth/signup/send-code',
      {
        schema: { body: signupSendCodeSchema },
        config: {
          rateLimit: { ...SIGNUP_SEND_CODE_LIMIT, hook: 'preHandler', keyGenerator: ipEmailKey }
        },
        preHandler: [sendCodeIp, otpDaily]
      },
      async (request, reply) => {
        await signup.sendCode(request.body.email, request.ip)
        return reply.code(204).send()
      }
    )

    app.post(
      '/auth/signup/verify-code',
      {
        schema: { body: signupVerifyCodeSchema },
        config: {
          rateLimit: { ...VERIFY_EMAIL_LIMIT, hook: 'preHandler', keyGenerator: ipEmailKey }
        }
      },
      async (request, reply) => {
        const { ticket, info } = await signup.verifyCode(request.body.email, request.body.code)
        reply.setCookie(SIGNUP_COOKIE, ticket, signupCookieOptions(env))
        return info
      }
    )

    app.get('/auth/signup/ticket', async (request) => {
      const ticket = request.cookies[SIGNUP_COOKIE]
      const info = ticket ? await signup.peek(ticket) : null
      if (!info) {
        throw new HttpError(404, 'signup_ticket_missing', signupTicketMissing().message)
      }
      return info
    })

    app.delete('/auth/signup/ticket', async (request, reply) => {
      const ticket = request.cookies[SIGNUP_COOKIE]
      if (ticket) await signup.discard(ticket)
      reply.clearCookie(SIGNUP_COOKIE, { path: SIGNUP_COOKIE_PATH })
      return reply.code(204).send()
    })

    app.post(
      '/auth/register',
      {
        schema: { body: registerSchema },
        // Đếm theo IP; hook preHandler để body đã được xác thực.
        config: { rateLimit: { ...REGISTER_LIMIT, hook: 'preHandler' } }
      },
      async (request, reply) => {
        let result: { userId: string; token: string }
        try {
          result = await auth.register(request.body, request.cookies[SIGNUP_COOKIE])
        } catch (err) {
          if (err instanceof HttpError && err.code === 'national_id_taken') {
            // Ném 429 khi đã chạm trần; nếu chưa thì tính một lượt rồi trả 409 như cũ.
            limiter.hit(nationalIdProbeKey(request), NATIONAL_ID_PROBE_LIMIT)
          }
          throw err
        }
        setSession(reply, result.token)
        reply.clearCookie(SIGNUP_COOKIE, { path: SIGNUP_COOKIE_PATH })
        reply.code(201)
        return me(result.userId)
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
          result = await auth.login(
            request.body.email,
            request.body.password,
            request.body.remember
          )
        } catch (err) {
          limiter.add(loginIpKey(request), loginIpLimit())
          throw err
        }
        const { userId, token } = result
        setSession(reply, token, request.body.remember)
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
