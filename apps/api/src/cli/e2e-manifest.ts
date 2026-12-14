// Kiểu của manifest do `db:seed-e2e` ghi ra; gói e2e đọc lại.

export type LaneCode = 'M' | 'T' | 'D' | 'W'
export const E2E_EMAIL_DOMAIN = 'e2e.local'

export type E2eActor = { key: string; id: string; email: string; fullName: string }

export type E2eLane = {
  code: LaneCode
  classId: string
  className: string
  roomName: string
  areaName: string
  gvcn: E2eActor
  teacher: E2eActor
  /** Học sinh Cờ đỏ: người chấm điểm nề nếp. */
  redFlag: E2eActor
  /** Giáo viên phụ trách nề nếp: xử lý xem lại. */
  discipline: E2eActor
  studentResults: E2eActor
  studentLeave: E2eActor
  studentAdHoc: E2eActor
  studentOffline: E2eActor
  studentReset: E2eActor
  longName: E2eActor
  appealEvaluationId: string
  offlineLeaveId: string
  /** Đánh giá nhân sự (D-125): mỗi làn một tổ riêng để các project chạy không giẫm nhau. */
  department: { id: string; name: string }
  staffLead: E2eActor
  staffMember: E2eActor
  staffPeer: E2eActor
  /** Phiếu tháng này của staffPeer (DRAFT, đã giao 1 việc). */
  peerEvaluationId: string
  /** Xếp loại quý (D-126): quý đã kết thúc gần nhất, luôn chốt được. */
  summaryPeriod: string
  /** Hai tổ riêng, mỗi tổ một người (staffRankA, staffRankB): tháng của quý trước đã duyệt, điểm mức Tốt. */
  rankDepartment: { id: string; name: string }
  rankDepartmentB: { id: string; name: string }
  staffRankA: E2eActor
  staffRankB: E2eActor
  /** Phiếu tháng cuối quý trước của staffMember (đã duyệt, đủ 3 chặng). */
  approvedEvaluationId: string
}

export type E2eManifest = {
  createdAt: string
  admin: E2eActor
  guard: E2eActor
  /** Hiệu trưởng dùng chung cho mọi làn (duyệt phiếu đánh giá nhân sự). */
  principal: E2eActor
  lanes: Partial<Record<LaneCode, E2eLane>>
}
