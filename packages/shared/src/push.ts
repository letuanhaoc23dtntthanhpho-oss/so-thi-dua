export type PushMessage = { title: string; body: string; url: string; tag: string }

export const PUSH_BODY_MAX = 180

export type PushEvent =
  | { type: 'account_approved' }
  | { type: 'account_rejected' }
  | { type: 'class_change_decided'; approved: boolean; toClassName: string }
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
    case 'class_change_decided':
      return e.approved
        ? {
            title: 'Đã được chuyển lớp',
            body: `Bạn đã được chuyển sang lớp ${e.toClassName}.`,
            url: '/tai-khoan',
            tag: 'class-change'
          }
        : {
            title: 'Yêu cầu đổi lớp bị từ chối',
            body: `Yêu cầu chuyển sang lớp ${e.toClassName} không được chấp nhận.`,
            url: '/tai-khoan',
            tag: 'class-change'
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
        url: '/hoc-vu/ra-ngoai',
        tag: `leave-${e.leaveId}`
      }
    case 'leave_decided':
      return {
        title: LEAVE_DECIDED_TITLE[e.outcome],
        body: `Đơn của ${e.studentName}`,
        url: '/hoc-vu/ra-ngoai',
        tag: `leave-${e.leaveId}`
      }
    case 'leave_overdue':
      return {
        title: 'Quá giờ chưa về',
        body: `${e.studentName}${cls(e.className)} quá giờ về ${e.overdueMinutes} phút`,
        url: '/hoc-vu/ra-ngoai',
        tag: `leave-${e.leaveId}`
      }
    case 'leave_ad_hoc':
      return {
        title: 'Ra ngoài không có đơn',
        body: `${e.studentName}${cls(e.className)} ra ngoài không có đơn — cần GVCN xác nhận`,
        url: '/hoc-vu/ra-ngoai',
        tag: `leave-${e.leaveId}`
      }
  }
}

export function buildPushMessage(e: PushEvent): PushMessage {
  const m = compose(e)
  return { ...m, body: clip(m.body) }
}
