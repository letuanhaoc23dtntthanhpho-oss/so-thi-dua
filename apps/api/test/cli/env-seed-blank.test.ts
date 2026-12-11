import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'

const base = {
  DATABASE_URL: 'postgresql://x',
  OTP_SECRET: 'test-otp-secret-0123456789',
  FILE_URL_SECRET: 'test-file-url-secret-0123456789abcdef'
}

describe('env SEED_*_PASSWORD', () => {
  it('rỗng = chưa đặt (seed bỏ qua), không làm API hỏng khi khởi động', () => {
    const env = loadEnv({ ...base, SEED_ADMIN_PASSWORD: '', SEED_PRINCIPAL_PASSWORD: '' })
    expect(env.SEED_ADMIN_PASSWORD).toBeUndefined()
    expect(env.SEED_PRINCIPAL_PASSWORD).toBeUndefined()
  })
  it('giá trị ngắn vẫn bị từ chối', () => {
    expect(() => loadEnv({ ...base, SEED_ADMIN_PASSWORD: '123' })).toThrow()
  })
})
