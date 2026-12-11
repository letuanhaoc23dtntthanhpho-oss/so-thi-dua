const PAGE_SUGGESTIONS: { prefix: string; items: string[] }[] = [
  {
    prefix: '/dang-ky',
    items: [
      'Hướng dẫn mình đăng ký tài khoản',
      'Mã xác minh gửi về đâu?',
      'Đăng ký bằng Google thế nào?'
    ]
  },
  {
    prefix: '/dang-nhap',
    items: [
      'Làm sao để đăng nhập?',
      'Mình quên mật khẩu thì làm sao?',
      'Đăng nhập bằng Google thế nào?',
      'Mình chưa có tài khoản?'
    ]
  },
  {
    prefix: '/quen-mat-khau',
    items: ['Hướng dẫn lấy lại mật khẩu', 'Mình không nhận được mã thì sao?']
  },
  {
    prefix: '/ne-nep/cham-diem',
    items: [
      'Hướng dẫn mình chấm điểm một phòng',
      'Sửa điểm đã chấm nhầm thế nào?',
      'Vì sao phải có ảnh minh chứng?'
    ]
  },
  {
    prefix: '/ne-nep/xem-lai',
    items: ['Hướng dẫn xử lý đề nghị xem lại', 'Đề nghị quá hạn là sao?']
  },
  {
    prefix: '/ne-nep/tong-ket',
    items: [
      'Xem xếp hạng thi đua tuần thế nào?',
      'Làm sao gửi đề nghị xem lại điểm?',
      'Xuất báo cáo tuần ra Excel'
    ]
  },
  {
    prefix: '/ne-nep/noi-dung',
    items: ['Hướng dẫn thêm tiêu chí và mức trừ', 'Thêm phòng hoặc khu vực để chấm']
  },
  {
    prefix: '/ne-nep/nhan-su',
    items: ['Gán học sinh làm Cờ đỏ thế nào?', 'Gán giáo viên phụ trách nề nếp']
  },
  {
    prefix: '/quan-ly',
    items: ['Duyệt tài khoản mới thế nào?', 'Khóa hoặc đặt lại mật khẩu cho tài khoản']
  },
  {
    prefix: '/lop',
    items: ['Tạo lớp mới thế nào?', 'Xem hồ sơ học sinh của lớp']
  },
  {
    prefix: '/hoc-vu',
    items: ['Học sinh xin ra ngoài thế nào?', 'Đăng thông báo cho cả trường', 'Sửa thời khóa biểu']
  },
  {
    prefix: '/tai-khoan',
    items: ['Đổi mật khẩu thế nào?', 'Bật thông báo trên điện thoại', 'Sửa họ tên của mình']
  }
]

const FALLBACK_IN_APP = [
  'Mình có thể làm gì ở trang này?',
  'Bật thông báo trên điện thoại thế nào?',
  'Đổi mật khẩu thế nào?'
]
const FALLBACK_GUEST = ['Quảng Ninh Edu dùng để làm gì?', 'Hướng dẫn mình đăng ký tài khoản']

/** 3–4 câu hỏi gợi ý theo trang đang mở. */
export function suggestionsFor(pathname: string, loggedIn: boolean): string[] {
  const hit = PAGE_SUGGESTIONS.find(
    (p) => pathname === p.prefix || pathname.startsWith(`${p.prefix}/`)
  )
  if (hit) return hit.items.slice(0, 4)
  return loggedIn ? FALLBACK_IN_APP : FALLBACK_GUEST
}
