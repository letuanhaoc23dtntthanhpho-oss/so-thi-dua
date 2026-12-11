import { describe, expect, it } from 'vitest'
import { fakeGoogleFromEnv } from '../../src/lib/fake-google'
import { googleConfigWarnings, loadEnv } from '../../src/config/env'

const DB = 'postgresql://sotd:sotd@localhost:5432'

describe('fakeGoogleFromEnv', () => {
  it('không bật khi thiếu E2E_FAKE_GOOGLE', () => {
    expect(fakeGoogleFromEnv({ DATABASE_URL: `${DB}/sotd_e2e` })).toBeNull()
  })
  it('bật được khi DB kết thúc _e2e và không ở production', () => {
    expect(
      fakeGoogleFromEnv({
        E2E_FAKE_GOOGLE: '1',
        NODE_ENV: 'test',
        DATABASE_URL: `${DB}/sotd_p15_e2e`
      })
    ).not.toBeNull()
  })
  it('ném lỗi ở production', () => {
    expect(() =>
      fakeGoogleFromEnv({
        E2E_FAKE_GOOGLE: '1',
        NODE_ENV: 'production',
        DATABASE_URL: `${DB}/x_e2e`
      })
    ).toThrow(/production/)
  })
  it('ném lỗi khi DB không kết thúc _e2e hoặc thiếu DATABASE_URL', () => {
    expect(() =>
      fakeGoogleFromEnv({
        E2E_FAKE_GOOGLE: '1',
        NODE_ENV: 'development',
        DATABASE_URL: `${DB}/sotd`
      })
    ).toThrow(/_e2e/)
    expect(() =>
      fakeGoogleFromEnv({
        E2E_FAKE_GOOGLE: '1',
        NODE_ENV: 'development',
        DATABASE_URL: `${DB}/sotd_e2e?schema=public&x=1x`
      })
    ).not.toThrow()
    expect(() => fakeGoogleFromEnv({ E2E_FAKE_GOOGLE: '1' })).toThrow(/_e2e/)
  })
})

describe('googleConfigWarnings', () => {
  const base = loadEnv()
  it('cảnh báo khi chỉ đặt một trong hai biến', () => {
    expect(
      googleConfigWarnings({ ...base, GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: undefined })
    ).toHaveLength(1)
    expect(
      googleConfigWarnings({ ...base, GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: 'b' })
    ).toHaveLength(1)
  })
  it('không cảnh báo khi đặt đủ hoặc không đặt', () => {
    expect(
      googleConfigWarnings({ ...base, GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })
    ).toEqual([])
    expect(
      googleConfigWarnings({
        ...base,
        GOOGLE_CLIENT_ID: undefined,
        GOOGLE_CLIENT_SECRET: undefined
      })
    ).toEqual([])
  })
})
