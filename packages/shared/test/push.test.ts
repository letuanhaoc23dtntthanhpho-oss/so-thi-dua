import { describe, expect, it } from 'vitest'
import { buildPushMessage, PUSH_BODY_MAX, type PushEvent } from '../src/push'
import { pushSubscriptionSchema, pushUnsubscribeSchema } from '../src/schemas/push'

const base = { criterionName: 'Vệ sinh', targetName: 'P101' }

const cases: [string, PushEvent, { title: string; body: string; url: string; tag: string }][] = [
  [
    'account_approved',
    { type: 'account_approved' },
    {
      title: 'Tài khoản đã được duyệt',
      body: 'Bạn đã dùng được ứng dụng. Mở app để bắt đầu.',
      url: '/',
      tag: 'account'
    }
  ],
  [
    'account_rejected',
    { type: 'account_rejected' },
    {
      title: 'Đăng ký chưa được chấp nhận',
      body: 'Hãy kiểm tra lại họ tên, lớp rồi gửi duyệt lại.',
      url: '/cho-duyet',
      tag: 'account'
    }
  ],
  [
    'appeal_new class',
    {
      type: 'appeal_new',
      appealId: 'a1',
      submitterLabel: 'Lớp trưởng',
      className: '10A1',
      ...base
    },
    {
      title: 'Đề nghị xem lại mới',
      body: 'Lớp trưởng · 10A1: Vệ sinh — P101',
      url: '/ne-nep/xem-lai?id=a1',
      tag: 'appeal-a1'
    }
  ],
  [
    'appeal_new no class',
    { type: 'appeal_new', appealId: 'a1', submitterLabel: 'GVCN', className: null, ...base },
    {
      title: 'Đề nghị xem lại mới',
      body: 'GVCN: Vệ sinh — P101',
      url: '/ne-nep/xem-lai?id=a1',
      tag: 'appeal-a1'
    }
  ],
  [
    'appeal_on_scored_row',
    { type: 'appeal_on_scored_row', appealId: 'a1', className: '10A1', ...base },
    {
      title: 'Dòng bạn chấm có đề nghị xem lại',
      body: 'Vệ sinh — P101 · 10A1',
      url: '/ne-nep/cham-diem/lich-su',
      tag: 'appeal-a1'
    }
  ],
  [
    'appeal_resolved accepted',
    {
      type: 'appeal_resolved',
      appealId: 'a1',
      accepted: true,
      newScore: 4.5,
      maxScore: 5,
      weekStart: '2026-12-07',
      classId: 'c1',
      ...base
    },
    {
      title: 'Đề nghị xem lại được chấp nhận',
      body: 'Vệ sinh — P101: điểm mới 4.5/5',
      url: '/ne-nep/tong-ket/chi-tiet?tuan=2026-12-07&lop=c1',
      tag: 'appeal-a1'
    }
  ],
  [
    'appeal_resolved accepted no class',
    {
      type: 'appeal_resolved',
      appealId: 'a1',
      accepted: true,
      newScore: 4.5,
      maxScore: 5,
      weekStart: '2026-12-07',
      classId: null,
      ...base
    },
    {
      title: 'Đề nghị xem lại được chấp nhận',
      body: 'Vệ sinh — P101: điểm mới 4.5/5',
      url: '/ne-nep/tong-ket/chi-tiet?tuan=2026-12-07',
      tag: 'appeal-a1'
    }
  ],
  [
    'appeal_resolved rejected',
    {
      type: 'appeal_resolved',
      appealId: 'a1',
      accepted: false,
      newScore: null,
      maxScore: 5,
      weekStart: '2026-12-07',
      classId: 'c1',
      ...base
    },
    {
      title: 'Đề nghị xem lại bị từ chối',
      body: 'Vệ sinh — P101: giữ nguyên điểm',
      url: '/ne-nep/tong-ket/chi-tiet?tuan=2026-12-07&lop=c1',
      tag: 'appeal-a1'
    }
  ],
  [
    'appeal_overdue',
    { type: 'appeal_overdue', appealId: 'a1', className: '10A1', ...base },
    {
      title: 'Đề nghị xem lại quá hạn',
      body: 'Vệ sinh — P101 · 10A1: chờ xử lý quá 48 giờ',
      url: '/ne-nep/xem-lai?id=a1',
      tag: 'appeal-a1'
    }
  ],
  [
    'announcement_new',
    { type: 'announcement_new', announcementId: 'n1', title: 'Họp lớp' },
    { title: 'Thông báo mới', body: 'Họp lớp', url: '/hoc-vu/thong-bao', tag: 'announcement-n1' }
  ],
  [
    'leave_new',
    { type: 'leave_new', leaveId: 'l1', studentName: 'Lò Văn An', className: '10A1' },
    {
      title: 'Đơn xin ra ngoài mới',
      body: 'Lò Văn An · 10A1 xin ra ngoài',
      url: '/hoc-vu/ra-vao-truong',
      tag: 'leave-l1'
    }
  ],
  [
    'leave_decided APPROVED',
    { type: 'leave_decided', leaveId: 'l1', outcome: 'APPROVED', studentName: 'Lò Văn An' },
    {
      title: 'Đơn ra ngoài đã được duyệt',
      body: 'Đơn của Lò Văn An',
      url: '/hoc-vu/ra-vao-truong',
      tag: 'leave-l1'
    }
  ],
  [
    'leave_decided REJECTED',
    { type: 'leave_decided', leaveId: 'l1', outcome: 'REJECTED', studentName: 'Lò Văn An' },
    {
      title: 'Đơn ra ngoài bị từ chối',
      body: 'Đơn của Lò Văn An',
      url: '/hoc-vu/ra-vao-truong',
      tag: 'leave-l1'
    }
  ],
  [
    'leave_decided REVOKED',
    { type: 'leave_decided', leaveId: 'l1', outcome: 'REVOKED', studentName: 'Lò Văn An' },
    {
      title: 'Đơn ra ngoài bị thu hồi',
      body: 'Đơn của Lò Văn An',
      url: '/hoc-vu/ra-vao-truong',
      tag: 'leave-l1'
    }
  ],
  [
    'leave_overdue',
    {
      type: 'leave_overdue',
      leaveId: 'l1',
      studentName: 'Lò Văn An',
      className: '10A1',
      overdueMinutes: 35
    },
    {
      title: 'Quá giờ chưa về',
      body: 'Lò Văn An · 10A1 quá giờ về 35 phút',
      url: '/hoc-vu/ra-vao-truong',
      tag: 'leave-l1'
    }
  ],
  [
    'leave_ad_hoc',
    { type: 'leave_ad_hoc', leaveId: 'l1', studentName: 'Lò Văn An', className: null },
    {
      title: 'Ra ngoài không có đơn',
      body: 'Lò Văn An ra ngoài không có đơn — cần GVCN xác nhận',
      url: '/hoc-vu/ra-vao-truong',
      tag: 'leave-l1'
    }
  ],
  [
    'timetable_changed',
    { type: 'timetable_changed', className: '10A1', weekStart: '2026-12-14' },
    {
      title: 'Thời khóa biểu thay đổi',
      body: 'Thời khóa biểu lớp 10A1 (tuần 14/12) vừa thay đổi',
      url: '/hoc-vu/thoi-khoa-bieu',
      tag: 'timetable-2026-12-14'
    }
  ],
  [
    'timetable_teaching_changed',
    { type: 'timetable_teaching_changed', weekStart: '2026-12-14' },
    {
      title: 'Lịch dạy thay đổi',
      body: 'Lịch dạy của bạn (tuần 14/12) vừa thay đổi',
      url: '/hoc-vu/thoi-khoa-bieu',
      tag: 'timetable-2026-12-14'
    }
  ],
  [
    'staff_eval_assigned',
    { type: 'staff_eval_assigned', month: '2026-12' },
    {
      title: 'Bạn được giao việc',
      body: 'Phiếu đánh giá tháng 12/2026 đã có việc được giao. Mở phiếu để xem.',
      url: '/danh-gia/phieu-cua-toi?thang=2026-12',
      tag: 'staff-eval-assigned-2026-12'
    }
  ],
  [
    'staff_eval_submitted',
    { type: 'staff_eval_submitted', month: '2026-12', personName: 'Lò Văn An' },
    {
      title: 'Có phiếu đánh giá chờ bạn',
      body: 'Lò Văn An đã nộp phiếu tháng 12/2026',
      url: '/danh-gia/to-cua-toi?thang=2026-12',
      tag: 'staff-eval-submitted-2026-12'
    }
  ],
  [
    'staff_eval_returned',
    { type: 'staff_eval_returned', month: '2026-12' },
    {
      title: 'Phiếu đánh giá bị trả lại',
      body: 'Phiếu tháng 12/2026 cần chỉnh sửa. Mở phiếu để xem lý do.',
      url: '/danh-gia/phieu-cua-toi?thang=2026-12',
      tag: 'staff-eval-returned-2026-12'
    }
  ],
  [
    'staff_eval_org_changed',
    {
      type: 'staff_eval_org_changed',
      kind: 'lead',
      text: 'Tổ Tự nhiên 1: trưởng tổ đổi thành Lò Văn An'
    },
    {
      title: 'Thay đổi người phụ trách tổ',
      body: 'Tổ Tự nhiên 1: trưởng tổ đổi thành Lò Văn An',
      url: '/danh-gia/cau-hinh',
      tag: 'staff-eval-org-lead'
    }
  ],
  [
    'staff_eval_approved',
    { type: 'staff_eval_approved', month: '2026-12' },
    {
      title: 'Phiếu đánh giá đã được duyệt',
      body: 'Phiếu tháng 12/2026 đã được duyệt. Mở phiếu để xem kết quả.',
      url: '/danh-gia/phieu-cua-toi?thang=2026-12',
      tag: 'staff-eval-approved-2026-12'
    }
  ],
  [
    'staff_eval_due_self',
    { type: 'staff_eval_due_self', month: '2026-11' },
    {
      title: 'Sắp hết hạn nộp phiếu đánh giá',
      body: 'Phiếu tháng 11/2026 chưa nộp. Hạn nộp là hết hôm nay.',
      url: '/danh-gia/phieu-cua-toi?thang=2026-11',
      tag: 'staff-eval-due-self-2026-11'
    }
  ],
  [
    'staff_eval_due_team',
    { type: 'staff_eval_due_team', month: '2026-11', count: 3 },
    {
      title: 'Sắp hết hạn tổ đánh giá',
      body: 'Còn 3 phiếu tháng 11/2026 chờ bạn đánh giá. Hạn là hết hôm nay.',
      url: '/danh-gia/to-cua-toi?thang=2026-11',
      tag: 'staff-eval-due-team-2026-11'
    }
  ],
  [
    'staff_eval_ranked (quý)',
    { type: 'staff_eval_ranked', period: '2026-Q4' },
    {
      title: 'Đã có kết quả xếp loại',
      body: 'Kết quả xếp loại Quý IV năm 2026 đã được công bố. Mở để xem.',
      url: '/danh-gia/ca-nam?nam=2026',
      tag: 'staff-eval-ranked-2026-Q4'
    }
  ],
  [
    'staff_eval_appeal_new',
    { type: 'staff_eval_appeal_new', appealId: 'k1', personName: 'Lò Văn An' },
    {
      title: 'Kiến nghị về kết quả đánh giá',
      body: 'Lò Văn An vừa gửi kiến nghị',
      url: '/danh-gia/kien-nghi',
      tag: 'staff-eval-appeal-k1'
    }
  ],
  [
    'staff_eval_appeal_due',
    { type: 'staff_eval_appeal_due', appealId: 'k1', personName: 'Lò Văn An' },
    {
      title: 'Kiến nghị sắp hết hạn trả lời',
      body: 'Kiến nghị của Lò Văn An cần trả lời trong hôm nay',
      url: '/danh-gia/kien-nghi',
      tag: 'staff-eval-appeal-k1'
    }
  ],
  [
    'staff_eval_appeal_resolved',
    {
      type: 'staff_eval_appeal_resolved',
      appealId: 'k1',
      targetLabel: 'Phiếu tháng 11/2026',
      url: '/danh-gia/phieu-cua-toi?thang=2026-11'
    },
    {
      title: 'Kiến nghị đã được trả lời',
      body: 'Phiếu tháng 11/2026: Hiệu trưởng đã trả lời kiến nghị của bạn',
      url: '/danh-gia/phieu-cua-toi?thang=2026-11',
      tag: 'staff-eval-appeal-k1'
    }
  ]
]

describe('buildPushMessage', () => {
  it.each(cases)('%s', (_n, event, expected) => {
    expect(buildPushMessage(event)).toEqual(expected)
  })

  it('cắt body quá dài còn 180 ký tự kết thúc bằng …', () => {
    const m = buildPushMessage({
      type: 'announcement_new',
      announcementId: 'n1',
      title: 'x'.repeat(300)
    })
    expect(PUSH_BODY_MAX).toBe(180)
    expect(m.body).toHaveLength(180)
    expect(m.body.endsWith('…')).toBe(true)
    expect(m.body.slice(0, 179)).toBe('x'.repeat(179))
  })

  it('không cắt body đúng 180 ký tự', () => {
    const m = buildPushMessage({
      type: 'announcement_new',
      announcementId: 'n1',
      title: 'x'.repeat(180)
    })
    expect(m.body).toHaveLength(180)
    expect(m.body.endsWith('…')).toBe(false)
  })
})

describe('pushSubscriptionSchema', () => {
  const keys = { p256dh: 'BNcRd_-1', auth: 'tBHI' }
  it('hợp lệ', () => {
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys
      }).success
    ).toBe(true)
  })
  it('chỉ nhận máy chủ đẩy tin đã biết (chống SSRF)', () => {
    const ok = [
      'https://fcm.googleapis.com/fcm/send/a',
      'https://updates.push.services.mozilla.com/wpush/v2/a',
      'https://db5p.notify.windows.com/w/?token=a',
      'https://web.push.apple.com/a',
      'https://api.push.apple.com/3/device/a'
    ]
    const bad = [
      'https://evil.example/x',
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://fcm.googleapis.com.evil.com/x',
      'https://evilnotify.windows.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x'
    ]
    for (const endpoint of ok) {
      expect(pushSubscriptionSchema.safeParse({ endpoint, keys }).success, endpoint).toBe(true)
    }
    for (const endpoint of bad) {
      expect(pushSubscriptionSchema.safeParse({ endpoint, keys }).success, endpoint).toBe(false)
    }
  })
  it('từ chối http', () => {
    expect(
      pushSubscriptionSchema.safeParse({ endpoint: 'http://push.example/x', keys }).success
    ).toBe(false)
  })
  it('từ chối khóa có dấu', () => {
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/x',
        keys: { ...keys, p256dh: 'có dấu' }
      }).success
    ).toBe(false)
  })
  it('từ chối thiếu keys', () => {
    expect(
      pushSubscriptionSchema.safeParse({ endpoint: 'https://fcm.googleapis.com/x' }).success
    ).toBe(false)
  })
  it('unsubscribe', () => {
    expect(pushUnsubscribeSchema.safeParse({ endpoint: 'https://p.example/x' }).success).toBe(true)
    expect(pushUnsubscribeSchema.safeParse({ endpoint: '' }).success).toBe(false)
  })
})
