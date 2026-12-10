import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import {
  createClass,
  createClassChangeRequest,
  createPushSubscription,
  createUser
} from '../helpers/factories'

describe('push: duyệt tài khoản và đổi lớp', () => {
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

  it('duyệt / từ chối đổi lớp gửi thông báo; xử lý lần 2 ⇒ 409 không gửi thêm', async () => {
    const gv2 = await createActor(app, prisma, { role: 'TEACHER' })
    const c1 = await createClass(prisma, '10A1')
    const c2 = await createClass(prisma, '10A2', { homeroomTeacherId: gv2.user.id })
    const s1 = await createUser(prisma, { role: 'STUDENT', status: 'ACTIVE', classId: c1.id })
    const s2 = await createUser(prisma, { role: 'STUDENT', status: 'ACTIVE', classId: c1.id })
    await createPushSubscription(prisma, s1.id)
    await createPushSubscription(prisma, s2.id)
    const r1 = await createClassChangeRequest(prisma, {
      studentId: s1.id,
      fromClassId: c1.id,
      toClassId: c2.id
    })
    const r2 = await createClassChangeRequest(prisma, {
      studentId: s2.id,
      fromClassId: c1.id,
      toClassId: c2.id
    })

    expect((await gv2.api.post(`/approvals/class-changes/${r1.id}/approve`)).statusCode).toBe(200)
    expect(push.sent).toHaveLength(1)
    expect(push.sent[0]!.message).toMatchObject({
      title: 'Đã được chuyển lớp',
      body: 'Bạn đã được chuyển sang lớp 10A2.'
    })

    expect((await gv2.api.post(`/approvals/class-changes/${r2.id}/reject`)).statusCode).toBe(200)
    expect(push.sent).toHaveLength(2)
    expect(push.sent[1]!.message).toMatchObject({
      title: 'Yêu cầu đổi lớp bị từ chối',
      body: 'Yêu cầu chuyển sang lớp 10A2 không được chấp nhận.'
    })

    const again = await gv2.api.post(`/approvals/class-changes/${r2.id}/reject`)
    expect([again.statusCode, again.json().error.code]).toEqual([409, 'already_decided'])
    expect(push.sent).toHaveLength(2)
  })
})
