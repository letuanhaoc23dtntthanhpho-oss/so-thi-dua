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

/** `from` do guard truyền qua `location.state`; chỉ nhận đường dẫn trong app, không phải trang khách. */
export function intendedPath(state: unknown): string | null {
  const from = (state as { from?: { pathname?: unknown; search?: unknown; hash?: unknown } } | null)
    ?.from
  const pathname = from?.pathname
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//')) {
    return null
  }
  if (
    ['/dang-nhap', '/dang-ky', '/quen-mat-khau', '/xac-nhan-email', '/cho-duyet'].includes(pathname)
  ) {
    return null
  }
  const search = typeof from?.search === 'string' ? from.search : ''
  const hash = typeof from?.hash === 'string' ? from.hash : ''
  return `${pathname}${search}${hash}`
}
