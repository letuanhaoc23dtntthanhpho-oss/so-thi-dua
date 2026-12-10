import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPushMessage } from '@sotd/shared'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createPushSubscription, createUser } from '../helpers/factories'
import { createNotifier } from '../../src/modules/push/notifier'
import { FakePush } from '../../src/lib/push'

describe('Notifier', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  const warn = vi.fn()
  const mk = (push: FakePush) => createNotifier({ prisma: ctx.prisma, push, logger: { warn } })

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    warn.mockClear()
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  it('bỏ trùng userIds, gửi tới mọi thiết bị', async () => {
    const u = await createUser(ctx.prisma)
    await createPushSubscription(ctx.prisma, u.id)
    await createPushSubscription(ctx.prisma, u.id)
    const push = new FakePush()
    await mk(push).notify([u.id, u.id], { type: 'account_approved' })
    expect(push.sent).toHaveLength(2)
    for (const s of push.sent)
      expect(s.message).toEqual(buildPushMessage({ type: 'account_approved' }))
  })

  it('gone ⇒ xóa subscription; throwing ⇒ không ném', async () => {
    const u = await createUser(ctx.prisma)
    const a = await createPushSubscription(ctx.prisma, u.id)
    const b = await createPushSubscription(ctx.prisma, u.id)
    const c = await createPushSubscription(ctx.prisma, u.id)
    const push = new FakePush()
    push.gone.add(a.endpoint)
    push.throwing.add(b.endpoint)
    await expect(mk(push).notify([u.id], { type: 'account_approved' })).resolves.toBeUndefined()
    expect(push.sent.map((s) => s.endpoint)).toEqual([c.endpoint])
    expect(warn).toHaveBeenCalled()
    const left = await ctx.prisma.pushSubscription.findMany({ select: { endpoint: true } })
    expect(left.map((x) => x.endpoint).sort()).toEqual([b.endpoint, c.endpoint].sort())
  })

  it('failing ⇒ giữ subscription, ghi cảnh báo', async () => {
    const u = await createUser(ctx.prisma)
    const a = await createPushSubscription(ctx.prisma, u.id)
    const push = new FakePush()
    push.failing.add(a.endpoint)
    await mk(push).notify([u.id], { type: 'account_approved' })
    expect(warn).toHaveBeenCalled()
    expect(await ctx.prisma.pushSubscription.count()).toBe(1)
  })

  it('người bị khóa / xóa không nhận', async () => {
    const locked = await createUser(ctx.prisma, { lockedAt: new Date() })
    const deleted = await createUser(ctx.prisma, { deletedAt: new Date() })
    await createPushSubscription(ctx.prisma, locked.id)
    await createPushSubscription(ctx.prisma, deleted.id)
    const push = new FakePush()
    await mk(push).notify([locked.id, deleted.id], { type: 'account_approved' })
    expect(push.sent).toHaveLength(0)
  })

  it('push tắt hoặc danh sách rỗng ⇒ không gửi', async () => {
    const u = await createUser(ctx.prisma)
    await createPushSubscription(ctx.prisma, u.id)
    const off = new FakePush({ enabled: false })
    await mk(off).notify([u.id], { type: 'account_approved' })
    expect(off.sent).toHaveLength(0)
    const on = new FakePush()
    await mk(on).notify([], { type: 'account_approved' })
    expect(on.sent).toHaveLength(0)
  })
})
