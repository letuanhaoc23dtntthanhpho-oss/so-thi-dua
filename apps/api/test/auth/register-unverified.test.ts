import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createClass, createUser, sampleProfile } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { signupVerificationsStep } from '../../src/jobs/account-retention'

const H = { 'x-app': 'sotd' }

describe('tài khoản UNVERIFIED cũ (không còn tạo mới)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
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

  it('không còn giữ chỗ: send-code vẫn 409 với email của tài khoản UNVERIFIED cũ, không tạo tài khoản mới', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    await squatter('cu@test.vn', '001234567890', cls.id)
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup/send-code',
      headers: H,
      payload: { email: 'cu@test.vn' }
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('email_taken')
  })

  it('đăng ký không tạo tài khoản UNVERIFIED: chưa có vé thì không có user nào', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'Chủ Thật',
        classId: cls.id,
        password: '123456',
        acceptPrivacy: true,
        profile: sampleProfile()
      }
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('signup_ticket_missing')
    expect(await ctx.prisma.user.count()).toBe(0)
  })

  it('job dọn: xóa SignupVerification quá 24 giờ, giữ dòng 1 giờ; không đụng tới user', async () => {
    const cls = await createClass(ctx.prisma, '10A1')
    const now = ctx.clock.now()
    const u = await squatter('cu@test.vn', '001111111111', cls.id, {
      createdAt: new Date(now.getTime() - 99 * 3_600_000)
    })
    const old = await ctx.prisma.signupVerification.create({
      data: {
        email: 'a@test.vn',
        expiresAt: new Date(now.getTime() - 24 * 3_600_000),
        createdAt: new Date(now.getTime() - 25 * 3_600_000)
      }
    })
    const fresh = await ctx.prisma.signupVerification.create({
      data: {
        email: 'b@test.vn',
        expiresAt: new Date(now.getTime() + 600_000),
        createdAt: new Date(now.getTime() - 3_600_000)
      }
    })
    expect(signupVerificationsStep.name).toBe('signupVerifications')
    const n = await signupVerificationsStep.run(
      {
        prisma: ctx.prisma,
        storage: ctx.storage,
        clock: ctx.clock,
        logger: { info: vi.fn(), warn: vi.fn() }
      },
      now
    )
    expect(n).toBe(1)
    expect(await ctx.prisma.signupVerification.findUnique({ where: { id: old.id } })).toBeNull()
    expect(await ctx.prisma.signupVerification.findUnique({ where: { id: fresh.id } })).not.toBeNull()
    expect(await ctx.prisma.user.findUnique({ where: { id: u.id } })).not.toBeNull()
  })
})
