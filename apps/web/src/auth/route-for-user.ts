import type { MeResponse } from '../api/auth'

export type AuthRoute = '/dang-nhap' | '/xac-nhan-email' | '/cho-duyet'

/** `null` nghĩa là được vào app. */
export function routeForUser(me: MeResponse | null): AuthRoute | null {
  if (!me) return '/dang-nhap'
  if (me.user.deletedAt) return '/cho-duyet'
  if (me.user.status === 'UNVERIFIED') return '/xac-nhan-email'
  if (me.user.status !== 'ACTIVE') return '/cho-duyet'
  return null
}
