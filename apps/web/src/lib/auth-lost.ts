const KEY = 'sotd:authLost'

export function rememberAuthLost(message: string): void {
  try {
    sessionStorage.setItem(KEY, message)
  } catch {
    // sessionStorage không dùng được: bỏ qua, chỉ mất thông điệp.
  }
}

/** Đọc rồi xóa. */
export function consumeAuthLostMessage(): string | null {
  try {
    const v = sessionStorage.getItem(KEY)
    if (v !== null) sessionStorage.removeItem(KEY)
    return v
  } catch {
    return null
  }
}
