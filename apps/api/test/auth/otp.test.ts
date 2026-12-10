import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { APP_NAME } from '@sotd/shared'
import { createPrisma } from '../../src/lib/prisma'
import { fixedClock } from '../../src/lib/clock'
import { createOtpService, OTP_TTL_MS, type OtpService } from '../../src/modules/auth/otp.service'
import { resetDb } from '../helpers/db'
import { createUser } from '../helpers/factories'
import { FakeMailer } from '../helpers/fakes'

const prisma = createPrisma(process.env.DATABASE_URL!)

describe('otp service', () => {
  let clock: ReturnType<typeof fixedClock>
  let mailer: FakeMailer
  let otp: OtpService

  beforeEach(async () => {
    await resetDb(prisma)
    clock = fixedClock('2026-12-09T02:00:00Z')
    mailer = new FakeMailer()
    otp = createOtpService({ prisma, mailer, clock, secret: 'test-otp-secret-0123456789' })
  })
  afterAll(() => prisma.$disconnect())

  const unverified = () => createUser(prisma, { status: 'UNVERIFIED', emailVerifiedAt: null })

  it('gửi mã 6 số và xác nhận đúng 1 lần', async () => {
    const u = await unverified()
    await otp.issue(u)
    const code = mailer.lastCodeFor(u.email)!
    expect(code).toMatch(/^\d{6}$/)
    expect(mailer.sent[0]?.subject).toBe(`Mã xác nhận ${APP_NAME}`)
    expect(mailer.sent[0]?.text).toContain('Mã có hiệu lực trong 10 phút.')
    expect(await otp.verify(u.id, code)).toBe('ok')
    expect(await otp.verify(u.id, code)).toBe('no_code')
  })

  it('DB chỉ lưu HMAC, không lưu mã', async () => {
    const u = await unverified()
    await otp.issue(u)
    const row = await prisma.emailOtp.findFirstOrThrow()
    expect(row.codeHash).not.toBe(mailer.lastCodeFor(u.email))
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('sai 5 lần thì mã chết, kể cả nhập đúng sau đó', async () => {
    const u = await unverified()
    await otp.issue(u)
    const code = mailer.lastCodeFor(u.email)!
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) expect(await otp.verify(u.id, wrong)).toBe('invalid')
    expect(await otp.verify(u.id, wrong)).toBe('too_many_attempts')
    expect(await otp.verify(u.id, code)).toBe('too_many_attempts')
  })

  it('quá 10 phút thì hết hạn', async () => {
    const u = await unverified()
    await otp.issue(u)
    clock.advance(OTP_TTL_MS + 1)
    expect(await otp.verify(u.id, mailer.lastCodeFor(u.email)!)).toBe('expired')
  })

  it('chưa có mã thì no_code', async () => {
    const u = await unverified()
    expect(await otp.verify(u.id, '123456')).toBe('no_code')
  })

  it('gửi lại trong 59 giây bị chặn; từ 60 giây được, mã cũ vô hiệu', async () => {
    const u = await unverified()
    await otp.issue(u)
    const old = mailer.lastCodeFor(u.email)!
    clock.advance(59_000)
    await expect(otp.issue(u)).rejects.toMatchObject({
      status: 429,
      code: 'otp_cooldown',
      details: { retryAfterSec: 1 }
    })
    clock.advance(1_000)
    await otp.issue(u)
    const fresh = mailer.lastCodeFor(u.email)!
    if (fresh !== old) expect(await otp.verify(u.id, old)).toBe('invalid')
    expect(await otp.verify(u.id, fresh)).toBe('ok')
  })

  it('mục đích không dùng chung: mã đặt lại không xác nhận email và ngược lại; cooldown tách theo mục đích', async () => {
    const u = await unverified()
    await otp.issue(u, 'VERIFY_EMAIL')
    const verifyCode = mailer.lastCodeFor(u.email)!
    await otp.issue(u, 'RESET_PASSWORD') // không bị cooldown của mã VERIFY_EMAIL, không vô hiệu nó
    const resetCode = mailer.lastCodeFor(u.email)!
    expect(mailer.sent[1]?.subject).toBe(`Mã đặt lại mật khẩu ${APP_NAME}`)
    expect(mailer.sent[1]?.text).toContain('Mã đặt lại mật khẩu của bạn là:')
    if (resetCode !== verifyCode) {
      expect(await otp.verify(u.id, resetCode, 'VERIFY_EMAIL')).toBe('invalid')
      expect(await otp.verify(u.id, verifyCode, 'RESET_PASSWORD')).toBe('invalid')
    }
    expect(await otp.verify(u.id, verifyCode, 'VERIFY_EMAIL')).toBe('ok')
    expect(await otp.verify(u.id, resetCode, 'RESET_PASSWORD')).toBe('ok')
    expect(await otp.verify(u.id, resetCode, 'RESET_PASSWORD')).toBe('no_code')
  })

  it('chỉ có mã RESET_PASSWORD ⇒ verify VERIFY_EMAIL là no_code (và ngược lại)', async () => {
    const u = await unverified()
    await otp.issue(u, 'RESET_PASSWORD')
    const code = mailer.lastCodeFor(u.email)!
    expect(await otp.verify(u.id, code, 'VERIFY_EMAIL')).toBe('no_code')
    expect(await otp.verify(u.id, code)).toBe('no_code')
    expect(await otp.verify(u.id, code, 'RESET_PASSWORD')).toBe('ok')
  })
  it('nhập sai song song không vượt quá 5 lượt thử', async () => {
    const u = await unverified()
    await otp.issue(u)
    const code = mailer.lastCodeFor(u.email)!
    const wrong = code === '000000' ? '111111' : '000000'
    const results = await Promise.all(Array.from({ length: 20 }, () => otp.verify(u.id, wrong)))
    const row = await prisma.emailOtp.findFirstOrThrow({ where: { userId: u.id } })
    expect(row.attempts).toBe(5)
    expect(results.filter((r) => r === 'invalid').length).toBeLessThanOrEqual(5)
    expect(await otp.verify(u.id, code)).toBe('too_many_attempts')
  })

  it('mã đúng ở lần thử thứ 5 vẫn được chấp nhận', async () => {
    const u = await unverified()
    await otp.issue(u)
    const code = mailer.lastCodeFor(u.email)!
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) expect(await otp.verify(u.id, wrong)).toBe('invalid')
    expect(await otp.verify(u.id, code)).toBe('ok')
  })
})
