export const AUTH_REDIRECT_ERRORS: Record<
  | 'google_failed'
  | 'google_linked_other'
  | 'google_reauth_mismatch'
  | 'google_cancelled'
  | 'account_locked'
  | 'class_deleted'
  | 'google_rate_limited',
  string
> = {
  google_failed: 'Đăng nhập bằng Google không thành công. Vui lòng thử lại.',
  google_cancelled: 'Bạn đã hủy đăng nhập bằng Google.',
  google_linked_other:
    'Email này đã liên kết với một tài khoản Google khác. Vui lòng đăng nhập bằng mật khẩu hoặc liên hệ nhà trường.',
  google_reauth_mismatch: 'Tài khoản Google vừa chọn không phải tài khoản đang đăng nhập.',
  account_locked: 'Tài khoản đã bị khóa. Vui lòng liên hệ nhà trường.',
  class_deleted: 'Lớp của bạn đã bị xóa. Vui lòng liên hệ giáo viên chủ nhiệm.',
  google_rate_limited:
    'Có quá nhiều lượt đăng nhập bằng Google từ mạng này. Vui lòng thử lại sau ít phút.'
}

const IN_APP = /Zalo|FBAN|FBAV|FB_IAB|Instagram|Line\//i

/** Trình duyệt nhúng trong app (Google chặn OAuth ở đây). */
export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP.test(userAgent)
}
