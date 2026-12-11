import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrisma } from '../../src/lib/prisma'
import { fixedClock, systemClock } from '../../src/lib/clock'
import { createSessionService, SESSION_TTL_MS } from '../../src/modules/auth/session.service'
import { resetDb } from '../helpers/db'
import { createUser } from '../helpers/factories'

const prisma = createPrisma(process.env.DATABASE_URL!)

describe('session service', () => {
  beforeEach(() => resetDb(prisma))
  afterAll(() => prisma.$disconnect())

  it('tạo rồi giải phiên ra userId; DB chỉ giữ hash', async () => {
    const u = await createUser(prisma)
    const svc = createSessionService({ prisma, clock: fixedClock('2026-12-09T00:00:00Z') })
    const token = await svc.create(u.id)
    expect(await svc.resolveUserId(token)).toBe(u.id)
    const row = await prisma.authSession.findFirstOrThrow()
    expect(row.tokenHash).not.toBe(token)
  })

  it('phiên quá 30 ngày bị hủy', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const token = await svc.create((await createUser(prisma)).id)
    clock.advance(SESSION_TTL_MS + 1)
    expect(await svc.resolveUserId(token)).toBeNull()
    expect(await prisma.authSession.count()).toBe(0)
  })

  it('revokeAll hủy mọi phiên của user', async () => {
    const u = await createUser(prisma)
    const svc = createSessionService({ prisma, clock: systemClock })
    const a = await svc.create(u.id)
    const b = await svc.create(u.id)
    await svc.revokeAll(u.id)
    expect(await svc.resolveUserId(a)).toBeNull()
    expect(await svc.resolveUserId(b)).toBeNull()
  })

  it('revoke hủy một phiên; token lạ trả null', async () => {
    const u = await createUser(prisma)
    const svc = createSessionService({ prisma, clock: systemClock })
    const a = await svc.create(u.id)
    const b = await svc.create(u.id)
    await svc.revoke(a)
    expect(await svc.resolveUserId(a)).toBeNull()
    expect(await svc.resolveUserId(b)).toBe(u.id)
    expect(await svc.resolveUserId('khong-co')).toBeNull()
  })
})

describe('session reauth (dấu xác nhận Google xóa tài khoản)', () => {
  beforeEach(() => resetDb(prisma))

  it('markReauth rồi consumeReauth: true một lần, lần hai false', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const token = await svc.create((await createUser(prisma)).id)
    expect(await svc.consumeReauth(token, clock.now())).toBe(false)
    await svc.markReauth(token)
    clock.advance(4 * 60_000)
    expect(await svc.consumeReauth(token, clock.now())).toBe(true)
    expect(await svc.consumeReauth(token, clock.now())).toBe(false)
    expect((await prisma.authSession.findFirstOrThrow()).reauthAt).toBeNull()
  })

  it('quá 5 phút thì false', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const token = await svc.create((await createUser(prisma)).id)
    await svc.markReauth(token)
    clock.advance(5 * 60_000 + 1)
    expect(await svc.consumeReauth(token, clock.now())).toBe(false)
  })

  it('dấu của phiên này không dùng được cho phiên khác; consume song song chỉ một thắng', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const u = await createUser(prisma)
    const a = await svc.create(u.id)
    const b = await svc.create(u.id)
    await svc.markReauth(a)
    expect(await svc.consumeReauth(b, clock.now())).toBe(false)
    const r = await Promise.all([svc.consumeReauth(a, clock.now()), svc.consumeReauth(a, clock.now())])
    expect(r.filter(Boolean)).toHaveLength(1)
  })
})
