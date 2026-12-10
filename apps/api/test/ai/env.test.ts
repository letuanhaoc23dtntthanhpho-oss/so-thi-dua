import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'

const base = {
  DATABASE_URL: 'postgresql://x',
  OTP_SECRET: 'test-otp-secret-0123456789',
  FILE_URL_SECRET: 'test-file-url-secret-0123456789abcdef'
}

describe('env AI', () => {
  it('gemini thiếu khóa', () => {
    expect(() => loadEnv({ ...base, AI_PROVIDER: 'gemini' })).toThrow(/GEMINI_API_KEY/)
  })
  it('claude thiếu khóa', () => {
    expect(() => loadEnv({ ...base, AI_PROVIDER: 'claude' })).toThrow(/ANTHROPIC_API_KEY/)
  })
  it('fake không cần khóa', () => {
    expect(loadEnv({ ...base, AI_PROVIDER: 'fake' }).AI_PROVIDER).toBe('fake')
  })
  it('mặc định', () => {
    const e = loadEnv(base)
    expect(e.AI_PROVIDER).toBe('fake')
    expect(e.GEMINI_MODEL).toBe('gemini-3.5-flash-lite')
    expect(e.ANTHROPIC_MODEL).toBe('claude-sonnet-5-5')
  })
  it('provider lạ bị từ chối', () => {
    expect(() => loadEnv({ ...base, AI_PROVIDER: 'openai' })).toThrow()
  })
})
