import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { decodeJpegBase64 } from '../../src/lib/images'
import { jpegBase64 } from '../helpers/images'

describe('decodeJpegBase64', () => {
  it('nhận JPEG', () => {
    const out = decodeJpegBase64(jpegBase64())
    expect(out).toBeInstanceOf(Uint8Array)
    expect(Array.from(out.slice(0, 3))).toEqual([255, 216, 255])
  })
  it('từ chối PNG, không phải base64, có tiền tố data:', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64')
    for (const s of [png, 'không phải base64!', 'data:image/jpeg;base64,/9j/']) {
      expect(() => decodeJpegBase64(s)).toThrowError(
        expect.objectContaining({ status: 400, code: 'invalid_image' })
      )
    }
  })
})

describe('loadEnv FILE_URL_SECRET', () => {
  const base = { DATABASE_URL: 'postgresql://x', OTP_SECRET: '0123456789abcdef' }
  it('thiếu hoặc ngắn ⇒ lỗi', () => {
    expect(() => loadEnv({ ...base })).toThrow()
    expect(() => loadEnv({ ...base, FILE_URL_SECRET: 'short' })).toThrow()
  })
  it('hợp lệ ⇒ STORAGE_DIR mặc định', () => {
    const env = loadEnv({ ...base, FILE_URL_SECRET: 'x'.repeat(32) })
    expect(env.STORAGE_DIR).toBe('./.data/files')
  })
})
