import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { registerAndLogin, signupTicket } from '../helpers/auth'
import { DEFAULT_PASSWORD, sampleProfile } from '../helpers/factories'

describe('đăng ký: chống dò số CCCD', () => {
  let close: (() => Promise<unknown>) | undefined
  afterAll(async () => {
    await close?.()
  })

  it('quá 10 lần national_id_taken/24 giờ/IP ⇒ 429 rate_limited', async () => {
    const { app, prisma, clock } = await createTestApp()
    close = () => app.close()
    const profile = sampleProfile()
    await registerAndLogin(app, { profile })
    const cls = await prisma.class.findFirstOrThrow({ where: { name: 'TEST-LOP' } })
    const attempt = async () =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-app': 'sotd', cookie: await signupTicket(app, `d-${randomUUID()}@test.vn`) },
        payload: {
          fullName: 'Người Dò',
          role: 'STUDENT',
          classId: cls.id,
          password: DEFAULT_PASSWORD,
          acceptPrivacy: true,
          profile
        }
      })
    for (let i = 0; i < 10; i++) {
      const r = await attempt()
      expect(r.statusCode).toBe(409)
      expect(r.json().error.code).toBe('national_id_taken')
    }
    const blocked = await attempt()
    expect(blocked.statusCode).toBe(429)
    expect(blocked.json().error.code).toBe('rate_limited')
    // Trần chỉ chặn các lần trùng CCCD: đăng ký hợp lệ từ cùng IP (Wi-Fi trường) vẫn qua.
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-app': 'sotd', cookie: await signupTicket(app, `ok-${randomUUID()}@test.vn`) },
      payload: {
        fullName: 'Học Sinh Mới',
        role: 'STUDENT',
        classId: cls.id,
        password: DEFAULT_PASSWORD,
        acceptPrivacy: true,
        profile: sampleProfile({ nationalId: '079200999123' })
      }
    })
    expect(ok.statusCode).toBe(201)
    clock.advance(24 * 3_600_000 + 1000)
    expect((await attempt()).statusCode).not.toBe(429)
  })
})
