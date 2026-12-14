import { periodLabel } from './staff-eval-summary'

export type PushMessage = { title: string; body: string; url: string; tag: string }

export const PUSH_BODY_MAX = 180

export type PushEvent =
  | { type: 'account_approved' }
  | { type: 'account_rejected' }
  | {
      type: 'appeal_new'
      appealId: string
      submitterLabel: string
      className: string | null
      criterionName: string
      targetName: string
    }
  | {
      type: 'appeal_on_scored_row'
      appealId: string
      className: string | null
      criterionName: string
      targetName: string
    }
  | {
      type: 'appeal_resolved'
      appealId: string
      accepted: boolean
      criterionName: string
      targetName: string
      newScore: number | null
      maxScore: number
      weekStart: string
      classId: string | null
    }
  | {
      type: 'appeal_overdue'
      appealId: string
      className: string | null
      criterionName: string
      targetName: string
    }
  // Các loại thông báo đẩy.
  | { type: 'announcement_new'; announcementId: string; title: string }
  | { type: 'leave_new'; leaveId: string; studentName: string; className: string | null }
  | {
      type: 'leave_decided'
      leaveId: string
      outcome: 'APPROVED' | 'REJECTED' | 'REVOKED'
      studentName: string
    }
  | {
      type: 'leave_overdue'
      leaveId: string
      studentName: string
      className: string | null
      overdueMinutes: number
    }
  | { type: 'leave_ad_hoc'; leaveId: string; studentName: string; className: string | null }
  | { type: 'timetable_changed'; className: string; weekStart: string }
  | { type: 'timetable_teaching_changed'; weekStart: string }
  // Đánh giá nhân sự (D-125): nội dung không có điểm số.
  | { type: 'staff_eval_assigned'; month: string }
  | { type: 'staff_eval_submitted'; month: string; personName: string }
  | { type: 'staff_eval_returned'; month: string }
  | { type: 'staff_eval_approved'; month: string }
  // Đợt 2 (D-126)
  | { type: 'staff_eval_due_self'; month: string }
  | { type: 'staff_eval_due_team'; month: string; count: number }
  | { type: 'staff_eval_ranked'; period: string }
  | { type: 'staff_eval_appeal_new'; appealId: string; personName: string }
  | { type: 'staff_eval_appeal_due'; appealId: string; personName: string }
  | {
      type: 'staff_eval_appeal_resolved'
      appealId: string
      targetLabel: string
      url: string
    }
  | { type: 'staff_eval_org_changed'; kind: 'lead' | 'overseer' | 'member'; text: string }

/** 'YYYY-MM-DD' -> 'DD/MM' */
const dm = (d: string): string => d.slice(8, 10) + '/' + d.slice(5, 7)

/** 'YYYY-MM' -> 'MM/YYYY' */
const my = (m: string): string => m.slice(5, 7) + '/' + m.slice(0, 4)

const cls = (className: string | null): string => (className ? ` · ${className}` : '')

const LEAVE_DECIDED_TITLE = {
  APPROVED: 'Đơn ra ngoài đã được duyệt',
  REJECTED: 'Đơn ra ngoài bị từ chối',
  REVOKED: 'Đơn ra ngoài bị thu hồi'
} as const

function clip(body: string): string {
  const chars = Array.from(body)
  return chars.length > PUSH_BODY_MAX ? chars.slice(0, PUSH_BODY_MAX - 1).join('') + '…' : body
}

function compose(e: PushEvent): PushMessage {
  switch (e.type) {
    case 'account_approved':
      return {
        title: 'Tài khoản đã được duyệt',
        body: 'Bạn đã dùng được ứng dụng. Mở app để bắt đầu.',
        url: '/',
        tag: 'account'
      }
    case 'account_rejected':
      return {
        title: 'Đăng ký chưa được chấp nhận',
        body: 'Hãy kiểm tra lại họ tên, lớp rồi gửi duyệt lại.',
        url: '/cho-duyet',
        tag: 'account'
      }
    case 'appeal_new':
      return {
        title: 'Đề nghị xem lại mới',
        body: `${e.submitterLabel}${cls(e.className)}: ${e.criterionName} — ${e.targetName}`,
        url: `/ne-nep/xem-lai?id=${e.appealId}`,
        tag: `appeal-${e.appealId}`
      }
    case 'appeal_on_scored_row':
      return {
        title: 'Dòng bạn chấm có đề nghị xem lại',
        body: `${e.criterionName} — ${e.targetName}${cls(e.className)}`,
        url: '/ne-nep/cham-diem/lich-su',
        tag: `appeal-${e.appealId}`
      }
    case 'appeal_resolved': {
      const url =
        `/ne-nep/tong-ket/chi-tiet?tuan=${e.weekStart}` +
        (e.classId !== null ? `&lop=${e.classId}` : '')
      return e.accepted
        ? {
            title: 'Đề nghị xem lại được chấp nhận',
            body: `${e.criterionName} — ${e.targetName}: điểm mới ${e.newScore}/${e.maxScore}`,
            url,
            tag: `appeal-${e.appealId}`
          }
        : {
            title: 'Đề nghị xem lại bị từ chối',
            body: `${e.criterionName} — ${e.targetName}: giữ nguyên điểm`,
            url,
            tag: `appeal-${e.appealId}`
          }
    }
    case 'appeal_overdue':
      return {
        title: 'Đề nghị xem lại quá hạn',
        body: `${e.criterionName} — ${e.targetName}${cls(e.className)}: chờ xử lý quá 48 giờ`,
        url: `/ne-nep/xem-lai?id=${e.appealId}`,
        tag: `appeal-${e.appealId}`
      }
    case 'announcement_new':
      return {
        title: 'Thông báo mới',
        body: e.title,
        url: '/hoc-vu/thong-bao',
        tag: `announcement-${e.announcementId}`
      }
    case 'leave_new':
      return {
        title: 'Đơn xin ra ngoài mới',
        body: `${e.studentName}${cls(e.className)} xin ra ngoài`,
        url: '/hoc-vu/ra-vao-truong',
        tag: `leave-${e.leaveId}`
      }
    case 'leave_decided':
      return {
        title: LEAVE_DECIDED_TITLE[e.outcome],
        body: `Đơn của ${e.studentName}`,
        url: '/hoc-vu/ra-vao-truong',
        tag: `leave-${e.leaveId}`
      }
    case 'leave_overdue':
      return {
        title: 'Quá giờ chưa về',
        body: `${e.studentName}${cls(e.className)} quá giờ về ${e.overdueMinutes} phút`,
        url: '/hoc-vu/ra-vao-truong',
        tag: `leave-${e.leaveId}`
      }
    case 'leave_ad_hoc':
      return {
        title: 'Ra ngoài không có đơn',
        body: `${e.studentName}${cls(e.className)} ra ngoài không có đơn — cần GVCN xác nhận`,
        url: '/hoc-vu/ra-vao-truong',
        tag: `leave-${e.leaveId}`
      }
    case 'timetable_changed':
      return {
        title: 'Thời khóa biểu thay đổi',
        body: 'Thời khóa biểu lớp ' + e.className + ' (tuần ' + dm(e.weekStart) + ') vừa thay đổi',
        url: '/hoc-vu/thoi-khoa-bieu',
        tag: 'timetable-' + e.weekStart
      }
    case 'timetable_teaching_changed':
      return {
        title: 'Lịch dạy thay đổi',
        body: 'Lịch dạy của bạn (tuần ' + dm(e.weekStart) + ') vừa thay đổi',
        url: '/hoc-vu/thoi-khoa-bieu',
        tag: 'timetable-' + e.weekStart
      }
    case 'staff_eval_assigned':
      return {
        title: 'Bạn được giao việc',
        body: `Phiếu đánh giá tháng ${my(e.month)} đã có việc được giao. Mở phiếu để xem.`,
        url: `/danh-gia/phieu-cua-toi?thang=${e.month}`,
        tag: `staff-eval-assigned-${e.month}`
      }
    case 'staff_eval_submitted':
      return {
        title: 'Có phiếu đánh giá chờ bạn',
        body: `${e.personName} đã nộp phiếu tháng ${my(e.month)}`,
        url: `/danh-gia/to-cua-toi?thang=${e.month}`,
        tag: `staff-eval-submitted-${e.month}`
      }
    case 'staff_eval_returned':
      return {
        title: 'Phiếu đánh giá bị trả lại',
        body: `Phiếu tháng ${my(e.month)} cần chỉnh sửa. Mở phiếu để xem lý do.`,
        url: `/danh-gia/phieu-cua-toi?thang=${e.month}`,
        tag: `staff-eval-returned-${e.month}`
      }
    case 'staff_eval_due_self':
      return {
        title: 'Sắp hết hạn nộp phiếu đánh giá',
        body: `Phiếu tháng ${my(e.month)} chưa nộp. Hạn nộp là hết hôm nay.`,
        url: `/danh-gia/phieu-cua-toi?thang=${e.month}`,
        tag: `staff-eval-due-self-${e.month}`
      }
    case 'staff_eval_due_team':
      return {
        title: 'Sắp hết hạn tổ đánh giá',
        body: `Còn ${e.count} phiếu tháng ${my(e.month)} chờ bạn đánh giá. Hạn là hết hôm nay.`,
        url: `/danh-gia/to-cua-toi?thang=${e.month}`,
        tag: `staff-eval-due-team-${e.month}`
      }
    case 'staff_eval_ranked':
      return {
        title: 'Đã có kết quả xếp loại',
        body: `Kết quả xếp loại ${periodLabel(e.period)} đã được công bố. Mở để xem.`,
        url: `/danh-gia/ca-nam?nam=${e.period.slice(0, 4)}`,
        tag: `staff-eval-ranked-${e.period}`
      }
    case 'staff_eval_appeal_new':
      return {
        title: 'Kiến nghị về kết quả đánh giá',
        body: `${e.personName} vừa gửi kiến nghị`,
        url: '/danh-gia/kien-nghi',
        tag: `staff-eval-appeal-${e.appealId}`
      }
    case 'staff_eval_appeal_due':
      return {
        title: 'Kiến nghị sắp hết hạn trả lời',
        body: `Kiến nghị của ${e.personName} cần trả lời trong hôm nay`,
        url: '/danh-gia/kien-nghi',
        tag: `staff-eval-appeal-${e.appealId}`
      }
    case 'staff_eval_appeal_resolved':
      return {
        title: 'Kiến nghị đã được trả lời',
        body: `${e.targetLabel}: Hiệu trưởng đã trả lời kiến nghị của bạn`,
        url: e.url,
        tag: `staff-eval-appeal-${e.appealId}`
      }
    case 'staff_eval_org_changed':
      return {
        title: 'Thay đổi người phụ trách tổ',
        body: e.text,
        url: '/danh-gia/cau-hinh',
        tag: `staff-eval-org-${e.kind}`
      }
    case 'staff_eval_approved':
      return {
        title: 'Phiếu đánh giá đã được duyệt',
        body: `Phiếu tháng ${my(e.month)} đã được duyệt. Mở phiếu để xem kết quả.`,
        url: `/danh-gia/phieu-cua-toi?thang=${e.month}`,
        tag: `staff-eval-approved-${e.month}`
      }
  }
}

export function buildPushMessage(e: PushEvent): PushMessage {
  const m = compose(e)
  return { ...m, body: clip(m.body) }
}
