/** Bỏ khoảng trắng đầu/cuối (dùng cho `normalize` của ô email). */
export const trimValue = (v: unknown): string | undefined =>
  typeof v === 'string' ? v.trim() : undefined

/** Bỏ mọi khoảng trắng (email, CCCD, số điện thoại, mã OTP). */
export const stripSpaces = (v: unknown): string | undefined =>
  typeof v === 'string' ? v.replace(/\s+/g, '') : undefined
