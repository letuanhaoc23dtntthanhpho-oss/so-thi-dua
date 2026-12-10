import type { FastifyInstance, LightMyRequestResponse } from 'fastify'
import type { User } from '../../src/generated/prisma/client.js'
import type { PrismaClient } from '../../src/lib/prisma'
import { loginAs } from './auth'
import { DEFAULT_PASSWORD, createUser } from './factories'

export type TestApi = {
  get: (url: string, payload?: unknown) => Promise<LightMyRequestResponse>
  post: (url: string, payload?: unknown) => Promise<LightMyRequestResponse>
  put: (url: string, payload?: unknown) => Promise<LightMyRequestResponse>
  patch: (url: string, payload?: unknown) => Promise<LightMyRequestResponse>
  delete: (url: string, payload?: unknown) => Promise<LightMyRequestResponse>
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

function makeApi(app: FastifyInstance, cookie?: string): TestApi {
  const call =
    (method: Method) =>
    (url: string, payload?: unknown): Promise<LightMyRequestResponse> => {
      const headers: Record<string, string> = { 'x-app': 'sotd' }
      if (cookie) headers.cookie = cookie
      return app.inject({
        method,
        url: `/api/v1${url}`,
        headers,
        ...(payload === undefined ? {} : { payload: payload as object })
      })
    }
  return {
    get: call('GET'),
    post: call('POST'),
    put: call('PUT'),
    patch: call('PATCH'),
    delete: call('DELETE')
  }
}

/** Client không đăng nhập (chỉ gắn `x-app: sotd`). `url` không gồm `/api/v1`. */
export function anonApi(app: FastifyInstance): TestApi {
  return makeApi(app)
}

/** Tạo user ACTIVE bằng `createUser`, đăng nhập bằng `loginAs`, trả client đã gắn cookie. */
export async function createActor(
  app: FastifyInstance,
  prisma: PrismaClient,
  overrides: Parameters<typeof createUser>[1] = {}
): Promise<{ user: User; cookie: string; api: TestApi }> {
  const user = await createUser(prisma, overrides)
  const cookie = await loginAs(app, user.email, overrides.password ?? DEFAULT_PASSWORD)
  return { user, cookie, api: makeApi(app, cookie) }
}
