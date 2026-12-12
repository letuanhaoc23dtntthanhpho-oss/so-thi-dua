import type { Capabilities } from './permissions'

/**
 * Danh mục điểm neo cố định cho trợ lý robot (spec 2026-12-11 §B4).
 * - `route`: đường dẫn đầy đủ của trang chứa phần tử; `null` = phần tử chung (menu, avatar).
 *   "Đúng trang" = `pathname === route` hoặc bắt đầu bằng `route + '/'` (xem `guideRouteMatches`).
 * - `capability`: quyền tối thiểu để thấy phần tử; máy chủ bỏ bước người hỏi không có quyền.
 * - `guest: true`: phần tử trên trang khách (Đăng nhập / Đăng ký / Quên mật khẩu).
 * Mỗi id phải được gắn `data-guide="<id>"` ở web (test `guide-anchors` quét nguồn) và có trong
 * bảng "Điểm neo" của `apps/api/knowledge/knowledge.md`.
 */
export type GuideTargetDef = {
  route: string | null
  label: string
  /** Một quyền, hoặc danh sách quyền (có một trong các quyền là đủ). */
  capability?: keyof Capabilities | readonly (keyof Capabilities)[]
  guest?: true
}

const SCORING = '/ne-nep/cham-diem'
const SUMMARY = '/ne-nep/tong-ket'
const CONTENT = '/ne-nep/noi-dung'
const STAFF = '/ne-nep/nhan-su'
const MANAGE = '/quan-ly'
const HOC_VU = '/hoc-vu'

export const GUIDE_TARGETS = {
  // Menu chính (máy tính: menu trái; điện thoại: thanh dưới)
  'nav.discipline': {
    route: null,
    label: 'Menu "Quản lý nề nếp" (nhóm)',
    capability: [
      'score',
      'viewAppeals',
      'viewDisciplineSummary',
      'manageCriteria',
      'manageRedFlags'
    ]
  },
  // Điện thoại: mục không vừa thanh dưới được gom vào nút "Thêm" (mở ngăn kéo). Máy tính không có nút này.
  'nav.more': {
    route: null,
    label: 'Nút "Thêm" trên thanh menu dưới của điện thoại (mở các mục menu còn lại)'
  },
  'nav.scoring': { route: null, label: 'Menu Chấm điểm', capability: 'score' },
  'nav.appeals': { route: null, label: 'Menu Xem lại', capability: 'viewAppeals' },
  'nav.summary': {
    route: null,
    label: 'Menu Tổng kết điểm nề nếp',
    capability: 'viewDisciplineSummary'
  },
  'nav.content': { route: null, label: 'Menu Nội dung chấm', capability: 'manageCriteria' },
  'nav.staff': {
    route: null,
    label: 'Menu Quản lý nhân sự chấm nề nếp',
    capability: 'manageRedFlags'
  },
  'nav.manage': {
    route: null,
    label: 'Menu Quản lý tài khoản',
    capability: ['approveUsers', 'manageOrg']
  },
  'nav.classes': { route: null, label: 'Menu Quản lý lớp học', capability: 'approveUsers' },
  'nav.academics': {
    route: null,
    label: 'Menu Học vụ',
    capability: ['viewAcademics', 'viewLeave']
  },

  // Avatar và menu tài khoản
  'user.avatar': { route: null, label: 'Ảnh đại diện góc phải (mở menu Tài khoản)' },
  'user.profile': { route: null, label: 'Mục "Xem thông tin cá nhân" trong menu Tài khoản' },
  'user.edit': { route: null, label: 'Mục "Thay đổi thông tin cá nhân" trong menu Tài khoản' },
  'user.password': { route: null, label: 'Mục "Đổi mật khẩu" trong menu Tài khoản' },
  'user.delete': { route: null, label: 'Mục "Xóa tài khoản" trong menu Tài khoản' },
  'user.logout': { route: null, label: 'Mục "Đăng xuất" trong menu Tài khoản' },
  'user.push': {
    route: '/tai-khoan/chinh-sua',
    label: 'Công tắc bật/tắt thông báo đẩy trên thiết bị này'
  },

  // Chấm điểm
  'scoring.category': { route: SCORING, label: 'Thanh chọn Nội dung chấm', capability: 'score' },
  'scoring.search': { route: SCORING, label: 'Ô "Tìm theo tên" đối tượng', capability: 'score' },
  'scoring.target': {
    route: SCORING,
    label: 'Dòng đối tượng cần chấm (chọn theo tên, ví dụ phòng 101)',
    capability: 'score'
  },
  'scoring.criterion': {
    route: SCORING,
    label: 'Khối một tiêu chí trong phiếu chấm',
    capability: 'score'
  },
  'scoring.level': {
    route: SCORING,
    label: 'Ô chọn một mức trừ của tiêu chí',
    capability: 'score'
  },
  'scoring.extra': {
    route: SCORING,
    label: 'Nút "+ Thêm lỗi phát sinh" của tiêu chí (mỗi lần bấm thêm một dòng điểm + lý do)',
    capability: 'score'
  },
  'scoring.photo': { route: SCORING, label: 'Chọn ảnh minh chứng', capability: 'score' },
  'scoring.save': {
    route: SCORING,
    label: 'Nút "Lưu phiếu" (hoặc "Không vi phạm – Lưu" khi không trừ điểm)',
    capability: 'score'
  },
  'scoring.history-tab': { route: SCORING, label: 'Tab Lịch sử chấm', capability: 'score' },

  // Xem lại (đề nghị xem lại)
  'appeals.filter': {
    route: '/ne-nep/xem-lai',
    label: 'Bộ lọc danh sách đề nghị xem lại',
    capability: 'viewAppeals'
  },
  'appeals.row': {
    route: '/ne-nep/xem-lai',
    label: 'Dòng đề nghị xem lại (mở chi tiết)',
    capability: 'viewAppeals'
  },
  'appeals.new-score': {
    route: '/ne-nep/xem-lai',
    label: 'Ô "Điểm mới" khi duyệt đề nghị',
    capability: 'handleAppeals'
  },
  'appeals.accept': {
    route: '/ne-nep/xem-lai',
    label: 'Nút "Chấp nhận" (duyệt) đề nghị',
    capability: 'handleAppeals'
  },
  'appeals.reject': {
    route: '/ne-nep/xem-lai',
    label: 'Nút Từ chối đề nghị',
    capability: 'handleAppeals'
  },

  // Tổng kết điểm nề nếp
  'summary.ranking-tab': {
    route: SUMMARY,
    label: 'Tab Xếp hạng tuần',
    capability: 'viewDisciplineSummary'
  },
  'summary.week': {
    route: `${SUMMARY}/xep-hang`,
    label: 'Ô chọn tuần',
    capability: 'viewDisciplineSummary'
  },
  'summary.export': {
    route: `${SUMMARY}/xep-hang`,
    label: 'Nút Xuất Excel báo cáo tuần',
    capability: 'viewDisciplineSummary'
  },
  'summary.detail-tab': {
    route: SUMMARY,
    label: 'Tab Chi tiết điểm',
    capability: 'viewDisciplineSummary'
  },
  'summary.appeal': {
    route: `${SUMMARY}/chi-tiet`,
    label: 'Nút "Đề nghị xem lại" trên một dòng điểm',
    capability: 'submitAppeals'
  },
  'summary.edit': {
    route: `${SUMMARY}/chi-tiet`,
    label: 'Nút Sửa trên một dòng điểm',
    capability: 'editAnyScore'
  },

  // Nội dung chấm
  'content.add': { route: CONTENT, label: 'Nút Thêm nội dung chấm', capability: 'manageCriteria' },
  'content.open': {
    route: CONTENT,
    label: 'Nút Mở một nội dung chấm (chọn theo tên)',
    capability: 'manageCriteria'
  },
  'content.targets-tab': {
    route: CONTENT,
    label: 'Tab Đối tượng (trong một nội dung chấm)',
    capability: 'manageCriteria'
  },
  'content.criteria-tab': {
    route: CONTENT,
    label: 'Tab Tiêu chí (trong một nội dung chấm)',
    capability: 'manageCriteria'
  },
  'content.add-target': {
    route: CONTENT,
    label: 'Nút Thêm đối tượng chấm',
    capability: 'manageCriteria'
  },
  'content.add-criterion': {
    route: CONTENT,
    label: 'Nút Thêm tiêu chí',
    capability: 'manageCriteria'
  },
  'content.add-level': {
    route: CONTENT,
    label: 'Nút Thêm mức trừ (trong hộp thoại tiêu chí)',
    capability: 'manageCriteria'
  },
  'content.import-targets': {
    route: CONTENT,
    label: 'Nút Nhập Excel đối tượng',
    capability: 'manageCriteria'
  },
  'content.import-criteria': {
    route: CONTENT,
    label: 'Nút Nhập Excel tiêu chí',
    capability: 'manageCriteria'
  },

  // Nhân sự chấm nề nếp
  'staff.redflag-tab': { route: STAFF, label: 'Tab Cờ đỏ', capability: 'manageRedFlags' },
  'staff.add-redflag': {
    route: `${STAFF}/co-do`,
    label: 'Nút Thêm học sinh Cờ đỏ',
    capability: 'manageRedFlags'
  },
  'staff.teacher-tab': {
    route: STAFF,
    label: 'Tab GV phụ trách nề nếp',
    capability: 'manageDisciplineTeachers'
  },
  'staff.add-teacher': {
    route: `${STAFF}/gv-ne-nep`,
    label: 'Nút Thêm giáo viên phụ trách nề nếp',
    capability: 'manageDisciplineTeachers'
  },

  // Quản lý tài khoản
  'manage.approvals-tab': {
    route: MANAGE,
    label: 'Tab Duyệt tài khoản',
    capability: 'approveUsers'
  },
  'manage.approve': {
    route: `${MANAGE}/duyet`,
    label: 'Nút Duyệt tài khoản',
    capability: 'approveUsers'
  },
  'manage.reject': {
    route: `${MANAGE}/duyet`,
    label: 'Nút Từ chối tài khoản',
    capability: 'approveUsers'
  },
  'manage.accounts-tab': {
    route: MANAGE,
    label: 'Tab Danh sách tài khoản',
    capability: 'manageOrg'
  },
  'manage.edit-role': {
    route: `${MANAGE}/tai-khoan`,
    label: 'Nút Sửa vai trò/lớp của tài khoản',
    capability: 'manageOrg'
  },
  'manage.lock': {
    route: `${MANAGE}/tai-khoan`,
    label: 'Nút Khóa tài khoản',
    capability: 'manageOrg'
  },
  'manage.reset-password': {
    route: `${MANAGE}/tai-khoan`,
    label: 'Nút Đặt lại mật khẩu',
    capability: 'manageOrg'
  },

  // Quản lý lớp học
  'classes.add': { route: '/lop', label: 'Nút Thêm lớp', capability: 'approveUsers' },
  'classes.name': {
    route: '/lop',
    label: 'Ô Tên lớp trong hộp thoại lớp',
    capability: 'approveUsers'
  },
  'classes.homeroom': {
    route: '/lop',
    label: 'Ô chọn Giáo viên chủ nhiệm trong hộp thoại lớp',
    capability: 'approveUsers'
  },
  'classes.students': {
    route: '/lop',
    label: 'Nút Học sinh (danh sách học sinh của lớp)',
    capability: 'approveUsers'
  },

  // Học vụ
  'academics.timetable-tab': {
    route: HOC_VU,
    label: 'Tab Thời khóa biểu',
    capability: 'viewAcademics'
  },
  'timetable.week': {
    route: `${HOC_VU}/thoi-khoa-bieu`,
    label: 'Nút chuyển Tuần này / Tuần sau (thời khóa biểu)',
    capability: 'viewAcademics'
  },
  'timetable.school-tab': {
    route: `${HOC_VU}/thoi-khoa-bieu`,
    label: 'Tab Sửa toàn trường (thời khóa biểu, chỉ trên máy tính)',
    capability: 'isAdmin'
  },
  'timetable.class-tab': {
    route: `${HOC_VU}/thoi-khoa-bieu`,
    label: 'Tab Sửa từng lớp (thời khóa biểu, chỉ trên máy tính)',
    capability: 'isAdmin'
  },
  'timetable.save': {
    route: `${HOC_VU}/thoi-khoa-bieu`,
    label: 'Nút Lưu thời khóa biểu (khi đang sửa)',
    capability: 'isAdmin'
  },
  'academics.leave-tab': {
    route: HOC_VU,
    label: 'Tab Quản lý học sinh ra/vào trường',
    capability: 'viewLeave'
  },
  'academics.request-leave': {
    route: `${HOC_VU}/ra-vao-truong`,
    label: 'Nút Xin ra ngoài',
    capability: 'requestLeave'
  },
  'academics.approve-leave': {
    route: `${HOC_VU}/ra-vao-truong`,
    label: 'Nút Duyệt đơn ra ngoài',
    capability: 'approveLeave'
  },
  'academics.gate-action': {
    route: `${HOC_VU}/ra-vao-truong`,
    label: 'Nút Ra / Về của học sinh ở màn hình cổng',
    capability: 'confirmGate'
  },
  'academics.adhoc': {
    route: `${HOC_VU}/ra-vao-truong`,
    label: 'Nút "Ra ngoài không có đơn" ở màn hình cổng',
    capability: 'confirmGate'
  },
  'academics.announcements-tab': {
    route: HOC_VU,
    label: 'Tab Thông báo',
    capability: 'viewAcademics'
  },
  'academics.add-announcement': {
    route: `${HOC_VU}/thong-bao`,
    label: 'Nút Tạo thông báo',
    capability: 'manageAcademics'
  },

  // Tài khoản cá nhân
  'account.fullname': {
    route: '/tai-khoan/chinh-sua',
    label: 'Ô Họ tên trong trang Thay đổi thông tin'
  },
  'account.password': {
    route: '/tai-khoan/doi-mat-khau',
    label: 'Ô Mật khẩu hiện tại trong trang Đổi mật khẩu'
  },

  // Trang khách: Đăng nhập
  'auth.email': { route: '/dang-nhap', label: 'Ô Email đăng nhập', guest: true },
  'auth.password': { route: '/dang-nhap', label: 'Ô Mật khẩu đăng nhập', guest: true },
  'auth.remember': { route: '/dang-nhap', label: 'Ô tick "Ghi nhớ đăng nhập"', guest: true },
  'auth.login': { route: '/dang-nhap', label: 'Nút Đăng nhập', guest: true },
  'auth.google': { route: '/dang-nhap', label: 'Nút "Tiếp tục với Google"', guest: true },
  'auth.forgot-link': { route: '/dang-nhap', label: 'Liên kết Quên mật khẩu', guest: true },
  'auth.register-link': { route: '/dang-nhap', label: 'Liên kết Đăng ký tài khoản', guest: true },

  // Trang khách: Đăng ký
  'register.email': { route: '/dang-ky', label: 'Ô Email đăng ký', guest: true },
  'register.send-code': { route: '/dang-ky', label: 'Nút "Gửi mã xác minh"', guest: true },
  'register.code': { route: '/dang-ky', label: 'Ô nhập mã xác minh 6 số', guest: true },
  'register.password': { route: '/dang-ky', label: 'Ô Mật khẩu đăng ký', guest: true },
  'register.confirm': { route: '/dang-ky', label: 'Ô Nhập lại mật khẩu', guest: true },
  'register.next': { route: '/dang-ky', label: 'Nút Tiếp tục (sang bước 2)', guest: true },
  'register.role': { route: '/dang-ky', label: 'Ô chọn vai trò khi đăng ký', guest: true },
  'register.fullname': { route: '/dang-ky', label: 'Ô Họ tên khi đăng ký', guest: true },
  'register.class': { route: '/dang-ky', label: 'Ô chọn Lớp khi đăng ký', guest: true },
  'register.accept': {
    route: '/dang-ky',
    label: 'Ô đồng ý điều khoản quyền riêng tư',
    guest: true
  },
  'register.submit': { route: '/dang-ky', label: 'Nút Đăng ký', guest: true },

  // Trang khách: Quên mật khẩu
  'forgot.email': { route: '/quen-mat-khau', label: 'Ô Email khôi phục mật khẩu', guest: true },
  'forgot.send': { route: '/quen-mat-khau', label: 'Nút Gửi mã khôi phục', guest: true }
} as const satisfies Record<string, GuideTargetDef>

export type GuideTargetId = keyof typeof GUIDE_TARGETS

export const GUIDE_TARGET_IDS = Object.keys(GUIDE_TARGETS) as GuideTargetId[]

export function isGuideTargetId(id: unknown): id is GuideTargetId {
  return typeof id === 'string' && Object.hasOwn(GUIDE_TARGETS, id)
}

/** Trang hiện tại đã là trang của điểm neo? `route === null` ⇒ luôn đúng (phần tử chung). */
export function guideRouteMatches(pathname: string, route: string | null): boolean {
  if (route === null) return true
  return pathname === route || pathname.startsWith(`${route}/`)
}
