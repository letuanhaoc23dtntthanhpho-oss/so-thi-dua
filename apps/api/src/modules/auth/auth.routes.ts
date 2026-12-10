import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema
} from '@sotd/shared'
import {
  FORGOT_PASSWORD_LIMIT,
  LOGIN_LIMIT,
  REGISTER_LIMIT,
  RESET_PASSWORD_LIMIT,
  ipEmailKey
} from '../../lib/rate-limits'
import type { Env } from '../../config/env'
import { requireAuth, requireUnverified, SESSION_COOKIE } from '../../plugins/auth'
import type { AuthService } from './auth.service'
import { toMe } from './me'
import { SESSION_TTL_MS } from './session.service'

export function authRoutes(deps: { env: Env; auth: AuthService }): FastifyPluginAsync {
  const { env, auth } = deps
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
        config: { rateLimit: { ...REGISTER_LIMIT, hook: 'preHandler' } }
      },
      async (request, reply) => {
        const { userId, token } = await auth.register(request.body)
        setSession(reply, token)
        reply.code(201)
        return me(userId)
      }
    )

    app.post(
      '/auth/verify-email',
      { schema: { body: verifyEmailSchema }, preHandler: [requireUnverified] },
      async (request) => {
        await auth.verifyEmail(request.user!, request.body.code)
        return me(request.user!.id)
      }
    )

    app.post('/auth/resend-otp', { preHandler: [requireUnverified] }, async (request, reply) => {
      await auth.resendOtp(request.user!)
      return reply.code(204).send()
    })

    app.post(
      '/auth/login',
      {
        schema: { body: loginSchema },
        config: {
          rateLimit: { ...LOGIN_LIMIT, hook: 'preHandler', keyGenerator: ipEmailKey }
        }
      },
      async (request, reply) => {
        const { userId, token } = await auth.login(request.body.email, request.body.password)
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
        }
      },
      async (request, reply) => {
        await auth.forgotPassword(request.body.email)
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
