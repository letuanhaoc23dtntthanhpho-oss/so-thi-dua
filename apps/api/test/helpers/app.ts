import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { buildApp, type AppDeps } from '../../src/app'
import { fixedClock } from '../../src/lib/clock'
import { InMemoryStorage } from '../../src/lib/storage'
import { FakePush } from '../../src/lib/push'
import { FakeMailer } from './fakes'

const prismaByApp = new WeakMap<FastifyInstance, AppDeps['prisma']>()
const mailerByApp = new WeakMap<FastifyInstance, FakeMailer>()

/** FakeMailer của app thử nghiệm (cho helper chỉ nhận `app`). */
export function mailerOf(app: FastifyInstance): FakeMailer {
  const mailer = mailerByApp.get(app)
  if (!mailer) throw new Error('App không được tạo bởi createTestApp')
  return mailer
}

/** Prisma client của app thử nghiệm (cho helper chỉ nhận `app`). */
export function prismaOf(app: FastifyInstance): AppDeps['prisma'] {
  const prisma = prismaByApp.get(app)
  if (!prisma) throw new Error('App không được tạo bởi createTestApp')
  return prisma
}

export type TestClock = ReturnType<typeof fixedClock>

export async function createTestApp(
  overrides?: Partial<Omit<AppDeps, 'mailer' | 'clock'>> & {
    mailer?: FakeMailer
    clock?: TestClock
    storage?: InMemoryStorage
    push?: FakePush
    routes?: FastifyPluginAsync
  }
): Promise<{
  app: FastifyInstance
  prisma: AppDeps['prisma']
  mailer: FakeMailer
  clock: TestClock
  storage: InMemoryStorage
  push: FakePush
}> {
  const env = overrides?.env ?? loadEnv()
  const prisma = overrides?.prisma ?? createPrisma(env.DATABASE_URL)
  const mailer = overrides?.mailer ?? new FakeMailer()
  const clock = overrides?.clock ?? fixedClock('2026-12-09T02:00:00Z')

  const storage = overrides?.storage ?? new InMemoryStorage({ secret: env.FILE_URL_SECRET, clock })

  const push = overrides?.push ?? new FakePush()

  const app = await buildApp({
    env,
    prisma,
    mailer,
    clock,
    storage,
    push,
    google: overrides?.google,
    assistant: overrides?.assistant,
    officeConverter: overrides?.officeConverter,
    logStream: overrides?.logStream
  })

  if (overrides?.routes) {
    await app.register(overrides.routes, { prefix: '/api/v1/_t' })
  }

  await app.ready()
  prismaByApp.set(app, prisma)
  mailerByApp.set(app, mailer)

  return { app, prisma, mailer, clock, storage, push }
}
