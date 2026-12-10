import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import { createUser } from '../helpers/factories'

const prisma = createPrisma(process.env.DATABASE_URL!)

describe('EmailOtp.purpose và User.privacyAcceptedAt', () => {
  beforeEach(() => resetDb(prisma))
  afterAll(() => prisma.$disconnect())

  it('purpose mặc định là VERIFY_EMAIL, nhận được RESET_PASSWORD', async () => {
    const u = await createUser(prisma)
    const base = { userId: u.id, codeHash: 'h', expiresAt: new Date('2026-12-09T02:10:00Z') }
    const a = await prisma.emailOtp.create({ data: base })
    const b = await prisma.emailOtp.create({ data: { ...base, purpose: 'RESET_PASSWORD' } })
    expect(a.purpose).toBe('VERIFY_EMAIL')
    expect(b.purpose).toBe('RESET_PASSWORD')
  })

  it('lưu và đọc lại privacyAcceptedAt; mặc định null', async () => {
    const at = new Date('2026-12-09T02:00:00Z')
    const u = await createUser(prisma, { privacyAcceptedAt: at })
    const v = await createUser(prisma)
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).privacyAcceptedAt
    ).toEqual(at)
    expect(v.privacyAcceptedAt).toBeNull()
  })
})
