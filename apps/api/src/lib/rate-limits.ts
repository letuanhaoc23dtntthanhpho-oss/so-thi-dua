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

/** Trần đăng nhập theo IP (mọi email), bổ sung cho LOGIN_LIMIT theo IP + email. */
export const LOGIN_IP_LIMIT = { max: 300, windowMs: 15 * 60_000 } as const
export const VERIFY_EMAIL_LIMIT = { max: 20, timeWindow: '15 minutes' } as const
export const SIGNUP_SEND_CODE_LIMIT = { max: 20, timeWindow: '15 minutes' } as const
/** Gửi mã đăng ký: trần theo IP (mọi email) — chặn dò email_taken và giữ hạn mức thư của tên miền. */
export const SIGNUP_SEND_CODE_IP_LIMIT = { max: 200, windowMs: 3_600_000 } as const
export const OTP_DAILY_WINDOW_MS = 24 * 3_600_000
/** Tối đa 10 phản hồi national_id_taken mỗi IP mỗi 24 giờ (chống dò CCCD ẩn danh). */
export const NATIONAL_ID_PROBE_LIMIT = { max: 10, windowMs: OTP_DAILY_WINDOW_MS } as const

/** Khóa giới hạn theo (địa chỉ mạng + người dùng đang đăng nhập). */
export function ipUserKey(request: { ip: string; user?: { id: string } | null }): string {
  return `${request.ip}|${request.user?.id ?? ''}`
}

/** Đổi mật khẩu / xóa tài khoản (kiểm mật khẩu hiện tại): 10 lần/15 phút/người dùng. */
export const ACCOUNT_PASSWORD_LIMIT = { max: 10, timeWindow: '15 minutes' } as const

/** Khóa giới hạn theo người dùng đang đăng nhập (không phụ thuộc IP). */
export function userKey(request: { ip: string; user?: { id: string } | null }): string {
  return `user|${request.user?.id ?? request.ip}`
}

/** Đăng nhập Google (start/callback): trần theo IP mỗi 15 phút; max lấy từ env GOOGLE_OAUTH_LIMIT_MAX. */
export const GOOGLE_OAUTH_LIMIT = { max: 300, windowMs: 15 * 60_000 } as const
