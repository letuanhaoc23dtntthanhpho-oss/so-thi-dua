import { normalizeEmail } from '@sotd/shared'

export const REGISTER_LIMIT = { max: 200, timeWindow: '1 hour' } as const
export const LOGIN_LIMIT = { max: 10, timeWindow: '15 minutes' } as const
export const FORGOT_PASSWORD_LIMIT = { max: 5, timeWindow: '1 hour' } as const
export const RESET_PASSWORD_LIMIT = { max: 10, timeWindow: '15 minutes' } as const

/** Khóa giới hạn theo (địa chỉ mạng + email trong body). */
export function ipEmailKey(request: { ip: string; body?: unknown }): string {
  const email = (request.body as { email?: string } | undefined)?.email ?? ''
  return `${request.ip}|${normalizeEmail(email)}`
}
