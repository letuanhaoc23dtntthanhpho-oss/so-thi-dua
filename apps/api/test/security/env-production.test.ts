import { describe, expect, it } from 'vitest'
import { loadEnv, productionWarnings } from '../../src/config/env'

const SECRET_A = 'q8Zr5mWx2LpV7nKb9TfC3hYd6GsJ1aEu4oRi0XwN'
const SECRET_B = 'Hk3Vd9Pq7ZmL2xTb5NcR8wYf1GjA6sEu0oIy4XnC'

const base = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://sotd:sotd@localhost:5432/sotd',
  OTP_SECRET: SECRET_A,
  FILE_URL_SECRET: SECRET_B,
  SMTP_HOST: 'smtp.gmail.com',
  SESSION_COOKIE_SECURE: 'true'
} as NodeJS.ProcessEnv

function without(key: string): NodeJS.ProcessEnv {
  const copy = { ...base }
  delete copy[key]
  return copy
}

const variants: Array<[string, (b: NodeJS.ProcessEnv) => NodeJS.ProcessEnv, string]> = [
  [
    'SESSION_COOKIE_SECURE=false',
    (b) => ({ ...b, SESSION_COOKIE_SECURE: 'false' }),
    'Production cần SESSION_COOKIE_SECURE=true'
  ],
  [
    'thiếu SMTP_HOST',
    () => without('SMTP_HOST'),
    'Production cần SMTP_HOST (không in mã OTP ra log)'
  ],
  [
    'có MAIL_OUTBOX_DIR',
    (b) => ({ ...b, MAIL_OUTBOX_DIR: 'x' }),
    'MAIL_OUTBOX_DIR chỉ dùng khi chạy e2e'
  ],
  [
    'OTP_SECRET chứa dev',
    (b) => ({ ...b, OTP_SECRET: 'dev-only-otp-secret-change-me-0123456789' }),
    'OTP_SECRET phải là chuỗi ngẫu nhiên dài ít nhất 32 ký tự'
  ],
  [
    'FILE_URL_SECRET chứa test',
    (b) => ({ ...b, FILE_URL_SECRET: 'test-file-url-secret-0123456789abcdef' }),
    'FILE_URL_SECRET phải là chuỗi ngẫu nhiên dài ít nhất 32 ký tự'
  ]
]

describe('loadEnv ở production', () => {
  it('cấu hình hợp lệ thì nạp được', () => {
    expect(() => loadEnv(base)).not.toThrow()
  })

  for (const [name, mutate, message] of variants) {
    it(`từ chối: ${name}`, () => {
      expect(() => loadEnv(mutate(base))).toThrow(message)
    })
    it(`chấp nhận ở development: ${name}`, () => {
      expect(() => loadEnv({ ...mutate(base), NODE_ENV: 'development' })).not.toThrow()
    })
  }

  it('TRUST_PROXY mặc định false, đặt true thì bật', () => {
    expect(loadEnv(base).TRUST_PROXY).toBe(false)
    expect(loadEnv({ ...base, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true)
  })
})

describe('productionWarnings', () => {
  it('cảnh báo gemini ở production', () => {
    const w = productionWarnings({ ...loadEnv(base), AI_PROVIDER: 'gemini' })
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('chuyển sang claude')
  })
  it('claude thì không cảnh báo', () => {
    expect(productionWarnings({ ...loadEnv(base), AI_PROVIDER: 'claude' })).toEqual([])
  })
  it('fake ở production cảnh báo; ở development thì không', () => {
    expect(productionWarnings({ ...loadEnv(base), AI_PROVIDER: 'fake' })).toHaveLength(1)
    const dev = loadEnv({ ...base, NODE_ENV: 'development' })
    expect(productionWarnings({ ...dev, AI_PROVIDER: 'fake' })).toEqual([])
  })
})
