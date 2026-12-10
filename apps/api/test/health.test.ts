import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestApp } from './helpers/app'
import { createPrisma } from '../src/lib/prisma'
import { assertTestDatabaseUrl } from './helpers/db'

describe('GET /api/v1/health', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeAll(async () => {
    ctx = await createTestApp()
  })
  afterAll(async () => {
    await ctx.app.close()
  })

  it('báo DB hoạt động', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok', db: 'ok' })
  })

  it('trả 503 khi không kết nối được DB', async () => {
    const dead = createPrisma('postgresql://sotd:sotd@127.0.0.1:1/none')
    const bad = await createTestApp({ prisma: dead })
    const res = await bad.app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(res.statusCode).toBe(503)
    expect(res.json()).toEqual({ status: 'degraded', db: 'down' })
    await bad.app.close()
  })
})

describe('assertTestDatabaseUrl', () => {
  it('chỉ chấp nhận DB có tên kết thúc bằng _test', () => {
    expect(() => assertTestDatabaseUrl('postgresql://sotd:sotd@localhost:5432/sotd')).toThrow(
      /_test/
    )
    expect(() =>
      assertTestDatabaseUrl('postgresql://sotd:sotd@localhost:5432/sotd_test?schema=public')
    ).not.toThrow()
  })
})
