import { Role } from '@sotd/shared'
import type { AuthUser } from '../../plugins/auth'
import type { Db } from './common'

// Chuỗi người đánh giá (brief Đợt 1): không ai đánh giá chính mình; Hiệu trưởng không có cấp trên;
// Phó hiệu trưởng do Hiệu trưởng đánh giá; còn lại: trưởng tổ, PHT phụ trách tổ, Hiệu trưởng.

export type Actor = { id: string; fullName: string; role: Role; canConfig: boolean }

export function actorOf(user: AuthUser, canConfig: boolean): Actor {
  return { id: user.id, fullName: user.fullName, role: user.role, canConfig }
}

export type Dept = {
  id: string
  name: string
  sortOrder: number
  leadId: string | null
  overseerId: string | null
  overseerRole: Role | null
}
export type DeptMap = Map<string, Dept>

const PERSON = { role: true, status: true, deletedAt: true, lockedAt: true } as const
const isLive = (u: { status: string; deletedAt: Date | null; lockedAt: Date | null }) =>
  u.status === 'ACTIVE' && u.deletedAt === null && u.lockedAt === null

export async function loadDepartments(db: Db): Promise<DeptMap> {
  const rows = await db.department.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      sortOrder: true,
      leadId: true,
      overseerId: true,
      lead: { select: PERSON },
      overseer: { select: PERSON }
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
  })
  return new Map(
    rows.map((d) => [
      d.id,
      {
        id: d.id,
        name: d.name,
        sortOrder: d.sortOrder,
        // Người đã khóa, xóa hoặc không còn vai trò hợp lệ coi như không có.
        leadId:
          d.lead && isLive(d.lead) && d.lead.role !== Role.STUDENT && d.lead.role !== Role.ADMIN
            ? d.leadId
            : null,
        overseerId:
          d.overseer &&
          isLive(d.overseer) &&
          (d.overseer.role === Role.VICE_PRINCIPAL || d.overseer.role === Role.PRINCIPAL)
            ? d.overseerId
            : null,
        overseerRole: d.overseer?.role ?? null
      }
    ])
  )
}

/** Người được đánh giá: tổ lấy theo phiếu nếu đã có, chưa có thì theo hồ sơ hiện tại. */
export type Subject = { userId: string | null; role: Role | null; deptId: string | null }

export type Relation = 'SELF' | 'CHAIN' | 'CONFIG' | 'NONE'

function isOverseer(actor: Actor, d: Dept): boolean {
  return d.overseerId === actor.id && actor.role === Role.VICE_PRINCIPAL
}

export function isReviewer(actor: Actor, s: Subject, depts: DeptMap): boolean {
  if (s.userId !== null && s.userId === actor.id) return false
  if (s.role === Role.PRINCIPAL) return false
  if (actor.role === Role.PRINCIPAL) return true
  if (s.role === Role.VICE_PRINCIPAL) return false
  const d = s.deptId ? depts.get(s.deptId) : undefined
  if (!d) return false
  return d.leadId === actor.id || isOverseer(actor, d)
}

export function relationOf(actor: Actor, s: Subject, depts: DeptMap): Relation {
  if (s.userId !== null && s.userId === actor.id) return 'SELF'
  if (isReviewer(actor, s, depts)) return 'CHAIN'
  return actor.canConfig ? 'CONFIG' : 'NONE'
}

/** Chuỗi chỉ có Hiệu trưởng: duyệt thẳng từ SUBMITTED. */
export function onlyPrincipalChain(s: Subject, depts: DeptMap): boolean {
  if (s.role === Role.PRINCIPAL) return false
  if (s.role === Role.VICE_PRINCIPAL) return true
  const d = s.deptId ? depts.get(s.deptId) : undefined
  if (!d) return true
  const leadOther = d.leadId !== null && d.leadId !== s.userId
  const overseerOther =
    d.overseerId !== null && d.overseerId !== s.userId && d.overseerRole === Role.VICE_PRINCIPAL
  return !leadOther && !overseerOther
}

/** Người nhận thông báo "đã nộp": người đầu chuỗi (trưởng tổ, rồi PHT phụ trách, rồi Hiệu trưởng). */
export function firstInChain(s: Subject, depts: DeptMap, principalIds: string[]): string[] {
  if (s.role === Role.PRINCIPAL) return []
  if (s.role !== Role.VICE_PRINCIPAL) {
    const d = s.deptId ? depts.get(s.deptId) : undefined
    if (d?.leadId && d.leadId !== s.userId) return [d.leadId]
    if (d?.overseerId && d.overseerId !== s.userId && d.overseerRole === Role.VICE_PRINCIPAL)
      return [d.overseerId]
  }
  return principalIds.filter((id) => id !== s.userId)
}

/** Có ít nhất một tổ để xem / quyền Hiệu trưởng (cùng nghĩa với capability `reviewStaff`). */
export function canReviewAny(actor: Actor, depts: DeptMap): boolean {
  if (actor.role === Role.PRINCIPAL) return true
  for (const d of depts.values()) {
    if (d.leadId === actor.id || isOverseer(actor, d)) return true
  }
  return false
}

/** Giao việc: người trong chuỗi, riêng Hiệu trưởng tự giao việc cho mình. */
export function canAssignRel(actor: Actor, rel: Relation): boolean {
  return rel === 'CHAIN' || (rel === 'SELF' && actor.role === Role.PRINCIPAL)
}

/** Có dòng hồ sơ nhân sự (kể cả đã gỡ tổ và vị trí) hoặc đã từng có phiếu. */
export async function hasStaffProfile(db: Db, actor: Actor): Promise<boolean> {
  if (actor.role === Role.STUDENT) return false
  const p = await db.staffProfile.findUnique({
    where: { userId: actor.id },
    select: { userId: true }
  })
  if (p) return true
  return (await db.staffEvaluation.count({ where: { userId: actor.id } })) > 0
}
