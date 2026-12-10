import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { createClass, createPushSubscription, createUser } from '../helpers/factories'

describe('push: duyệt tài khoản', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma
  let push: typeof ctx.push

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma, push } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  const pending = (classId: string) =>
    createUser(prisma, { role: 'STUDENT', status: 'PENDING', classId })

  it('duyệt / từ chối tài khoản gửi thông báo; duyệt lại 409 không gửi thêm', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const c = await createClass(prisma, '10A1')
    const s1 = await pending(c.id)
    const s2 = await pending(c.id)
    const sub1 = await createPushSubscription(prisma, s1.id)
    const sub2 = await createPushSubscription(prisma, s2.id)

    expect((await admin.api.post(`/approvals/users/${s1.id}/approve`)).statusCode).toBe(200)
    expect(push.sent).toHaveLength(1)
    expect(push.sent[0]!.endpoint).toBe(sub1.endpoint)
    expect(push.sent[0]!.message).toMatchObject({ title: 'Tài khoản đã được duyệt', url: '/' })

    expect((await admin.api.post(`/approvals/users/${s2.id}/reject`)).statusCode).toBe(200)
    expect(push.sent).toHaveLength(2)
    expect(push.sent[1]!.endpoint).toBe(sub2.endpoint)
    expect(push.sent[1]!.message).toMatchObject({
      title: 'Đăng ký chưa được chấp nhận',
      url: '/cho-duyet'
    })

    const again = await admin.api.post(`/approvals/users/${s1.id}/approve`)
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'invalid_status'])
    expect(push.sent).toHaveLength(2)
  })

  it('push lỗi không làm hỏng việc duyệt', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const c = await createClass(prisma, '10A1')
    const s = await pending(c.id)
    const sub = await createPushSubscription(prisma, s.id)
    push.throwing.add(sub.endpoint)
    expect((await admin.api.post(`/approvals/users/${s.id}/approve`)).statusCode).toBe(200)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: s.id } })).status).toBe('ACTIVE')
  })
})
