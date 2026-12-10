import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createClass, createUser, sampleProfile } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { unverifiedAccountsStep } from '../../src/jobs/account-retention'

const H = { 'x-app': 'sotd' }

describe('đăng ký đè tài khoản chưa xác minh', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  const register = async (email: string, nationalId: string, classId: string) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'Chủ Thật',
        classId,
        email,
        password: '123456',
        acceptPrivacy: true,
        profile: { ...sampleProfile(), nationalId }
      }
    })

  async function squatter(email: string, nationalId: string, classId: string, extra = {}) {
    return createUser(ctx.prisma, {
      email,
      role: 'STUDENT',
      classId,
      status: 'UNVERIFIED',
      emailVerifiedAt: null,
      createdAt: new Date(ctx.clock.now().getTime() - 20 * 60_000),
      studentProfile: { create: { ...(await profileRow(nationalId)) } },
      ...extra
    } as never)
  }
  const profileRow = async (nationalId: string) => {
    const { profileData } = await import('../../src/modules/student-profiles/profile-data')
    return profileData({ ...sampleProfile(), nationalId })
  }

  it('email đang bị tài khoản UNVERIFIED giữ → đăng ký đè thành công', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    const old = await squatter('chuthat@test.vn', '001234567890', cls.id)
    const res = await register('chuthat@test.vn', '009999999999', cls.id)
    expect(res.statusCode).toBe(201)
    expect(await ctx.prisma.user.findUnique({ where: { id: old.id } })).toBeNull()
    expect(await ctx.prisma.user.count({ where: { email: 'chuthat@test.vn' } })).toBe(1)
  })

  it('CCCD đang bị tài khoản UNVERIFIED giữ → được giải phóng', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    const old = await squatter('ke-chiem@test.vn', '001234567890', cls.id)
    const res = await register('chuthat@test.vn', '001234567890', cls.id)
    expect(res.statusCode).toBe(201)
    expect(await ctx.prisma.user.findUnique({ where: { id: old.id } })).toBeNull()
  })

  it('tài khoản UNVERIFIED vừa tạo (dưới 15 phút) vẫn giữ email/CCCD: 409', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    const recent = { createdAt: new Date(ctx.clock.now().getTime() - 5 * 60_000) }
    const old = await squatter('moi@test.vn', '001234567890', cls.id, recent)
    const a = await register('moi@test.vn', '009999999999', cls.id)
    expect(a.statusCode).toBe(409)
    expect(a.json().error.code).toBe('email_taken')
    const b = await register('khac2@test.vn', '001234567890', cls.id)
    expect(b.statusCode).toBe(409)
    expect(b.json().error.code).toBe('national_id_taken')
    expect(await ctx.prisma.user.findUnique({ where: { id: old.id } })).not.toBeNull()
  })

  it('email của tài khoản đã xác minh vẫn 409; CCCD của tài khoản đã xác minh vẫn 409', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    await squatter('that@test.vn', '001234567890', cls.id, {
      status: 'PENDING',
      emailVerifiedAt: new Date()
    })
    const a = await register('that@test.vn', '009999999999', cls.id)
    expect(a.statusCode).toBe(409)
    expect(a.json().error.code).toBe('email_taken')
    const b = await register('khac@test.vn', '001234567890', cls.id)
    expect(b.statusCode).toBe(409)
    expect(b.json().error.code).toBe('national_id_taken')
  })

  it('job dọn: xóa UNVERIFIED quá 24 giờ cùng hồ sơ/OTP/phiên, giữ cái mới và đã xác minh', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    const now = ctx.clock.now()
    const old = await squatter('cu@test.vn', '001111111111', cls.id, {
      createdAt: new Date(now.getTime() - 25 * 3_600_000)
    })
    const fresh = await squatter('moi@test.vn', '002222222222', cls.id, {
      createdAt: new Date(now.getTime() - 23 * 3_600_000)
    })
    const verified = await squatter('ok@test.vn', '003333333333', cls.id, {
      status: 'PENDING',
      emailVerifiedAt: new Date(),
      createdAt: new Date(now.getTime() - 99 * 3_600_000)
    })
    await ctx.prisma.authSession.create({
      data: { userId: old.id, tokenHash: 'h1', expiresAt: new Date(now.getTime() + 86_400_000) }
    })
    await ctx.prisma.emailOtp.create({
      data: {
        userId: old.id,
        codeHash: 'x',
        expiresAt: new Date(now.getTime() + 1000)
      }
    })
    const n = await unverifiedAccountsStep.run(
      {
        prisma: ctx.prisma,
        storage: ctx.storage,
        clock: ctx.clock,
        logger: { info: vi.fn(), warn: vi.fn() }
      },
      now
    )
    expect(n).toBe(1)
    expect(await ctx.prisma.user.findUnique({ where: { id: old.id } })).toBeNull()
    expect(await ctx.prisma.studentProfile.count({ where: { userId: old.id } })).toBe(0)
    expect(await ctx.prisma.emailOtp.count({ where: { userId: old.id } })).toBe(0)
    expect(await ctx.prisma.authSession.count({ where: { userId: old.id } })).toBe(0)
    expect(await ctx.prisma.user.findUnique({ where: { id: fresh.id } })).not.toBeNull()
    expect(await ctx.prisma.user.findUnique({ where: { id: verified.id } })).not.toBeNull()
  })
})
