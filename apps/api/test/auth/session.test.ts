import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrisma } from '../../src/lib/prisma'
import { fixedClock, systemClock } from '../../src/lib/clock'
import {
  createSessionService,
  SESSION_TTL_MS,
  SHORT_SESSION_TTL_MS
} from '../../src/modules/auth/session.service'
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
    expect((await svc.resolve(token))?.userId).toBe(u.id)
    const row = await prisma.authSession.findFirstOrThrow()
    expect(row.tokenHash).not.toBe(token)
  })

  it('phiên quá 90 ngày bị hủy', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const token = await svc.create((await createUser(prisma)).id)
    clock.advance(SESSION_TTL_MS + 1)
    expect(await svc.resolve(token)).toBeNull()
    expect(await prisma.authSession.count()).toBe(0)
  })

  it('revokeAll hủy mọi phiên của user', async () => {
    const u = await createUser(prisma)
    const svc = createSessionService({ prisma, clock: systemClock })
    const a = await svc.create(u.id)
    const b = await svc.create(u.id)
    await svc.revokeAll(u.id)
    expect(await svc.resolve(a)).toBeNull()
    expect(await svc.resolve(b)).toBeNull()
  })

  it('revoke hủy một phiên; token lạ trả null', async () => {
    const u = await createUser(prisma)
    const svc = createSessionService({ prisma, clock: systemClock })
    const a = await svc.create(u.id)
    const b = await svc.create(u.id)
    await svc.revoke(a)
    expect(await svc.resolve(a)).toBeNull()
    expect((await svc.resolve(b))?.userId).toBe(u.id)
    expect(await svc.resolve('khong-co')).toBeNull()
  })
})

describe('session trượt (persistent)', () => {
  beforeEach(() => resetDb(prisma))
  const DAY = 24 * 3600_000

  it('persistent dùng sau 2 ngày: renewed, hạn = now + 90 ngày; cùng ngày: không gia hạn', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const token = await svc.create((await createUser(prisma)).id)
    clock.advance(2 * DAY)
    const r = await svc.resolve(token)
    expect(r).toMatchObject({ persistent: true, renewed: true })
    const row = await prisma.authSession.findFirstOrThrow()
    expect(row.expiresAt.getTime()).toBe(clock.now().getTime() + SESSION_TTL_MS)
    clock.advance(3600_000)
    expect((await svc.resolve(token))?.renewed).toBe(false)
  })

  it('không persistent: hết hạn sau 24 giờ không dùng, dùng thì trượt', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const u = await createUser(prisma)
    const a = await svc.create(u.id, { persistent: false })
    const b = await svc.create(u.id, { persistent: false })
    const row = await prisma.authSession.findFirstOrThrow({ where: { persistent: false } })
    expect(row.expiresAt.getTime()).toBe(clock.now().getTime() + SHORT_SESSION_TTL_MS)
    clock.advance(2 * 3600_000)
    expect(await svc.resolve(a)).toMatchObject({ persistent: false, renewed: true })
    clock.advance(SHORT_SESSION_TTL_MS + 1)
    expect(await svc.resolve(b)).toBeNull()
    expect(await svc.resolve(a)).toBeNull()
  })

  it('phiên cũ tạo trước migration (không có persistent) mặc định persistent và gia hạn được', async () => {
    const clock = fixedClock('2026-12-09T00:00:00Z')
    const svc = createSessionService({ prisma, clock })
    const u = await createUser(prisma)
    const token = 'phien-cu-token'
    const { createHash } = await import('node:crypto')
    await prisma.$executeRaw`INSERT INTO "AuthSession" (id, "userId", "tokenHash", "expiresAt", "createdAt", "lastUsedAt")
      VALUES (gen_random_uuid(), ${u.id}::uuid, ${createHash('sha256').update(token).digest('hex')}, ${new Date(clock.now().getTime() + 20 * DAY)}, ${clock.now()}, ${clock.now()})`
    const r = await svc.resolve(token)
    expect(r).toMatchObject({ userId: u.id, persistent: true, renewed: true })
    const row = await prisma.authSession.findFirstOrThrow()
    expect(row.expiresAt.getTime()).toBe(clock.now().getTime() + SESSION_TTL_MS)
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
    const r = await Promise.all([
      svc.consumeReauth(a, clock.now()),
      svc.consumeReauth(a, clock.now())
    ])
    expect(r.filter(Boolean)).toHaveLength(1)
  })
})
