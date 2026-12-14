import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AUTH_DIR, MANIFEST_PATH } from './env'

// Sao chép từ apps/api/src/cli/e2e-manifest.ts (không import chéo gói).
export type LaneCode = 'M' | 'T' | 'D' | 'W'

export type E2eActor = { key: string; id: string; email: string; fullName: string }

export type E2eLane = {
  code: LaneCode
  classId: string
  className: string
  roomName: string
  areaName: string
  gvcn: E2eActor
  teacher: E2eActor
  redFlag: E2eActor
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
  principal: E2eActor
  lanes: Partial<Record<LaneCode, E2eLane>>
}

const LANE_BY_PROJECT: Record<string, LaneCode> = {
  mobile: 'M',
  tablet: 'T',
  desktop: 'D',
  'webkit-mobile': 'W'
}

export function readManifest(): E2eManifest {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as E2eManifest
}

export function laneOf(projectName: string): E2eLane {
  const code = LANE_BY_PROJECT[projectName]
  if (!code) throw new Error(`Project "${projectName}" không có làn dữ liệu`)
  const lane = readManifest().lanes[code]
  if (!lane) throw new Error(`Manifest thiếu làn ${code}`)
  return lane
}

export function authFile(actor: E2eActor): string {
  return join(AUTH_DIR, `${actor.key}.json`)
}

export function allActors(m: E2eManifest): E2eActor[] {
  const out: E2eActor[] = [m.admin, m.guard, m.principal]
  for (const lane of Object.values(m.lanes)) {
    if (!lane) continue
    out.push(
      lane.gvcn,
      lane.teacher,
      lane.redFlag,
      lane.discipline,
      lane.studentResults,
      lane.studentLeave,
      lane.studentAdHoc,
      lane.studentOffline,
      lane.studentReset,
      lane.longName,
      lane.staffLead,
      lane.staffMember,
      lane.staffPeer,
      lane.staffRankA,
      lane.staffRankB
    )
  }
  return out
}
