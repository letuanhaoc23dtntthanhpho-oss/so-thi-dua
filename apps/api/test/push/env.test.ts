import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPushSender } from '../../src/lib/push'
import { formatVapidEnv } from '../../src/cli/vapid-keys'

const base = {
  DATABASE_URL: 'postgresql://x',
  OTP_SECRET: 'test-otp-secret-0123456789',
  FILE_URL_SECRET: 'test-file-url-secret-0123456789abcdef'
}

describe('VAPID env', () => {
  it('không đặt VAPID_* ⇒ push tắt', () => {
    const s = createPushSender(loadEnv({ ...base }))
    expect(s.enabled).toBe(false)
    expect(s.publicKey).toBeNull()
  })

  it('chỉ một khóa ⇒ lỗi', () => {
    expect(() => loadEnv({ ...base, VAPID_PUBLIC_KEY: 'P' })).toThrow(
      'Cần đặt đủ VAPID_PUBLIC_KEY và VAPID_PRIVATE_KEY'
    )
    expect(() => loadEnv({ ...base, VAPID_PRIVATE_KEY: 'K' })).toThrow(
      'Cần đặt đủ VAPID_PUBLIC_KEY và VAPID_PRIVATE_KEY'
    )
  })

  it('subject sai ⇒ lỗi', () => {
    expect(() =>
      loadEnv({
        ...base,
        VAPID_PUBLIC_KEY: 'P',
        VAPID_PRIVATE_KEY: 'K',
        VAPID_SUBJECT: 'admin@truong.vn'
      })
    ).toThrow('VAPID_SUBJECT phải bắt đầu bằng mailto: hoặc https://')
    expect(() => loadEnv({ ...base, VAPID_PUBLIC_KEY: 'P', VAPID_PRIVATE_KEY: 'K' })).toThrow(
      'VAPID_SUBJECT phải bắt đầu bằng mailto: hoặc https://'
    )
  })

  it('đủ cấu hình ⇒ bật', () => {
    const s = createPushSender(
      loadEnv({
        ...base,
        VAPID_PUBLIC_KEY: 'P',
        VAPID_PRIVATE_KEY: 'K',
        VAPID_SUBJECT: 'mailto:admin@truong.vn'
      })
    )
    expect(s.enabled).toBe(true)
    expect(s.publicKey).toBe('P')
  })

  it('formatVapidEnv', () => {
    expect(formatVapidEnv({ publicKey: 'P', privateKey: 'K' })).toBe(
      'VAPID_PUBLIC_KEY=P\nVAPID_PRIVATE_KEY=K'
    )
  })
})
