import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { changePasswordSchema, deleteAccountSchema, updateNameSchema } from '@sotd/shared'
import { ACCOUNT_PASSWORD_LIMIT, userKey } from '../../lib/rate-limits'
import { requireActive, requireAuth, SESSION_COOKIE } from '../../plugins/auth'
import type { AuthService } from '../auth/auth.service'
import { toMe } from '../auth/me'
import type { AccountService } from './account.service'

export function accountRoutes(deps: {
  auth: AuthService
  account: AccountService
}): FastifyPluginAsync {
  const { auth, account } = deps
  const me = async (userId: string) => toMe(await auth.loadAuthUser(userId))

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.patch(
      '/account',
      { schema: { body: updateNameSchema }, preHandler: [requireAuth] },
      async (request) => {
        await account.updateName(request.user!.id, request.body.fullName)
        return me(request.user!.id)
      }
    )

    app.post('/account/resubmit', { preHandler: [requireAuth] }, async (request) => {
      await account.resubmit(request.user!)
      return me(request.user!.id)
    })

    app.post(
      '/account/password',
      {
        schema: { body: changePasswordSchema },
        config: {
          rateLimit: { ...ACCOUNT_PASSWORD_LIMIT, hook: 'preHandler', keyGenerator: userKey }
        },
        preHandler: [requireActive]
      },
      async (request, reply) => {
        await account.changePassword(request.user!, request.sessionToken!, request.body)
        return reply.code(204).send()
      }
    )

    app.delete(
      '/account',
      {
        schema: { body: deleteAccountSchema },
        config: {
          rateLimit: { ...ACCOUNT_PASSWORD_LIMIT, hook: 'preHandler', keyGenerator: userKey }
        },
        preHandler: [requireActive]
      },
      async (request, reply) => {
        await account.deleteAccount(request.user!, request.sessionToken!, request.body.password)
        reply.clearCookie(SESSION_COOKIE, { path: '/' })
        return reply.code(204).send()
      }
    )
  }
}
