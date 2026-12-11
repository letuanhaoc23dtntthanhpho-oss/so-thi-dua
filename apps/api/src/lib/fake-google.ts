import type { GoogleIdentity, GoogleOAuth } from './google-oauth'

/**
 * Google giả CHỈ cho e2e (E2E_FAKE_GOOGLE=1). `authUrl` trỏ thẳng về callback;
 * mã `e2e:<email>` (do e2e gắn vào URL callback) quyết định danh tính. Mã khác bị từ chối.
 */
export function createFakeGoogle(): GoogleOAuth {
  return {
    authUrl({ state, redirectUri }) {
      const u = new URL(redirectUri)
      u.searchParams.set('code', 'ok-code')
      u.searchParams.set('state', state)
      return u.toString()
    },
    async exchange({ code }): Promise<GoogleIdentity> {
      const m = /^e2e:(.+@.+)$/.exec(code)
      if (!m) throw new Error('fake google: mã không hợp lệ')
      const email = m[1]!.toLowerCase()
      return { sub: `fake-${email}`, email, emailVerified: true, name: 'Học Sinh Google' }
    }
  }
}

/** Trả Google giả nếu bật; ném lỗi khi bật nhầm (production hoặc DB không phải *_e2e). */
export function fakeGoogleFromEnv(
  e: Record<string, string | undefined> = process.env
): GoogleOAuth | null {
  if (e.E2E_FAKE_GOOGLE !== '1') return null
  if (e.NODE_ENV === 'production') {
    throw new Error('E2E_FAKE_GOOGLE=1 không được bật ở production')
  }
  const dbName = /\/([^/?#]+)(?:[?#].*)?$/.exec(e.DATABASE_URL ?? '')?.[1] ?? ''
  if (!dbName.endsWith('_e2e')) {
    throw new Error('E2E_FAKE_GOOGLE=1 chỉ chạy với cơ sở dữ liệu có tên kết thúc _e2e')
  }
  return createFakeGoogle()
}
