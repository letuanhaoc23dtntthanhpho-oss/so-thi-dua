import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { anonApi, createActor } from '../helpers/http'
import { createPushSubscription } from '../helpers/factories'
import { FakePush } from '../../src/lib/push'

const body = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/e1',
  keys: { p256dh: 'BNcRd', auth: 'tBHI' }
}

describe('push routes', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  const setup = async (push?: FakePush) => {
    ctx = await createTestApp(push ? { push } : undefined)
    await resetDb(ctx.prisma)
  }
  afterEach(async () => {
    await ctx.app.close()
  })

  describe('GET /push/vapid-public-key', () => {
    beforeEach(() => setup())
    it('trả khóa; chưa đăng nhập 401', async () => {
      const a = await createActor(ctx.app, ctx.prisma)
      const r = await a.api.get('/push/vapid-public-key')
      expect(r.statusCode).toBe(200)
      expect(r.json()).toEqual({ publicKey: 'test-vapid-public-key' })
      expect((await anonApi(ctx.app).get('/push/vapid-public-key')).statusCode).toBe(401)
    })
  })

  it('push tắt ⇒ publicKey null; POST ⇒ 503 push_disabled', async () => {
    await setup(new FakePush({ enabled: false }))
    const a = await createActor(ctx.app, ctx.prisma)
    expect((await a.api.get('/push/vapid-public-key')).json()).toEqual({ publicKey: null })
    const r = await a.api.post('/push/subscriptions', body)
    expect(r.statusCode).toBe(503)
    expect(r.json().error.code).toBe('push_disabled')
  })

  describe('POST/DELETE /push/subscriptions', () => {
    beforeEach(() => setup())

    it('PENDING đã xác nhận email ⇒ 204 (D-54)', async () => {
      const a = await createActor(ctx.app, ctx.prisma, { status: 'PENDING' })
      expect((await a.api.post('/push/subscriptions', body)).statusCode).toBe(204)
      const rows = await ctx.prisma.pushSubscription.findMany()
      expect(rows).toHaveLength(1)
      expect(rows[0]!.userId).toBe(a.user.id)
      expect(rows[0]!.createdAt).toEqual(ctx.clock.now())
    })

    it('chưa xác nhận email ⇒ 403 email_unverified', async () => {
      const a = await createActor(ctx.app, ctx.prisma, {
        status: 'UNVERIFIED',
        emailVerifiedAt: null
      })
      const r = await a.api.post('/push/subscriptions', body)
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('email_unverified')
    })

    it('đã xóa mềm ⇒ 403 account_inactive', async () => {
      const a = await createActor(ctx.app, ctx.prisma)
      await ctx.prisma.user.update({ where: { id: a.user.id }, data: { deletedAt: new Date() } })
      const r = await a.api.post('/push/subscriptions', body)
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('account_inactive')
    })

    it('người khác đăng ký cùng endpoint ⇒ chuyển chủ', async () => {
      const a = await createActor(ctx.app, ctx.prisma)
      const b = await createActor(ctx.app, ctx.prisma)
      await a.api.post('/push/subscriptions', body)
      expect((await b.api.post('/push/subscriptions', body)).statusCode).toBe(204)
      const rows = await ctx.prisma.pushSubscription.findMany()
      expect(rows).toHaveLength(1)
      expect(rows[0]!.userId).toBe(b.user.id)
    })

    it('endpoint http ⇒ 400 validation_failed', async () => {
      const a = await createActor(ctx.app, ctx.prisma)
      const r = await a.api.post('/push/subscriptions', {
        ...body,
        endpoint: 'http://push.example.test/e1'
      })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('validation_failed')
    })

    it('tối đa 10 thiết bị, xóa cái cũ nhất', async () => {
      const a = await createActor(ctx.app, ctx.prisma)
      for (let i = 0; i < 10; i++) {
        await createPushSubscription(ctx.prisma, a.user.id, {
          endpoint: `https://fcm.googleapis.com/fcm/send/old${i}`,
          createdAt: new Date(Date.UTC(2026, 11, 1 + i))
        })
      }
      expect((await a.api.post('/push/subscriptions', body)).statusCode).toBe(204)
      const eps = (await ctx.prisma.pushSubscription.findMany()).map((r) => r.endpoint)
      expect(eps).toHaveLength(10)
      expect(eps).not.toContain('https://fcm.googleapis.com/fcm/send/old0')
      expect(eps).toContain(body.endpoint)
    })

    it('DELETE: của mình bị xóa, của người khác còn', async () => {
      const a = await createActor(ctx.app, ctx.prisma)
      const b = await createActor(ctx.app, ctx.prisma)
      await createPushSubscription(ctx.prisma, a.user.id, {
        endpoint: 'https://fcm.googleapis.com/fcm/send/a'
      })
      await createPushSubscription(ctx.prisma, b.user.id, {
        endpoint: 'https://fcm.googleapis.com/fcm/send/b'
      })
      expect(
        (
          await a.api.delete('/push/subscriptions', {
            endpoint: 'https://fcm.googleapis.com/fcm/send/a'
          })
        ).statusCode
      ).toBe(204)
      expect(
        (
          await a.api.delete('/push/subscriptions', {
            endpoint: 'https://fcm.googleapis.com/fcm/send/b'
          })
        ).statusCode
      ).toBe(204)
      const eps = (await ctx.prisma.pushSubscription.findMany()).map((r) => r.endpoint)
      expect(eps).toEqual(['https://fcm.googleapis.com/fcm/send/b'])
    })
  })
})

describe('POST /push/subscriptions: máy chủ lạ', () => {
  it('endpoint ngoài danh sách push service ⇒ 400 validation_failed, không lưu', async () => {
    const ctx = await createTestApp()
    try {
      await resetDb(ctx.prisma)
      const a = await createActor(ctx.app, ctx.prisma)
      for (const endpoint of ['https://127.0.0.1/x', 'https://internal.example.test/e1']) {
        const r = await a.api.post('/push/subscriptions', { ...body, endpoint })
        expect(r.statusCode).toBe(400)
        expect(r.json().error.code).toBe('validation_failed')
      }
      expect(await ctx.prisma.pushSubscription.count()).toBe(0)
    } finally {
      await ctx.app.close()
    }
  })
})
