import { Role } from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import { relationOf, type Actor, type DeptMap, type Relation, type Subject } from './access'
import type { Db } from './common'

export type Candidate = {
  userId: string
  fullName: string
  role: Role
  deptId: string | null
  deptName: string | null
  positionId: string | null
  positionName: string | null
  teamQuantities: boolean
  eval: Prisma.StaffEvaluationGetPayload<{
    include: { tasks: true; stages: { select: { stage: true; totals: true; data: true } } }
  }> | null
  subject: Subject
  rel: Relation
}

/**
 * Mọi người có hồ sơ (hoặc đã có phiếu tháng này) cùng quan hệ với người xem.
 * Tổ lấy theo phiếu nếu đã có, chưa có thì theo hồ sơ hiện tại.
 */
export async function loadCandidates(
  db: Db,
  actor: Actor,
  depts: DeptMap,
  month: string,
  departmentId: string | undefined,
  keep: (rel: Relation) => boolean
): Promise<Candidate[]> {
  const [profiles, evals] = await Promise.all([
    db.staffProfile.findMany({
      // Tài khoản đã khóa (nghỉ việc) chỉ còn hiện ở tháng đã có phiếu, lấy từ danh sách phiếu bên dưới.
      where: {
        OR: [{ departmentId: { not: null } }, { positionId: { not: null } }],
        user: { status: 'ACTIVE', deletedAt: null, lockedAt: null, role: { not: 'STUDENT' } }
      },
      select: {
        userId: true,
        departmentId: true,
        positionId: true,
        position: { select: { name: true, teamQuantities: true, deletedAt: true } },
        department: { select: { name: true } },
        user: { select: { fullName: true, role: true } }
      }
    }),
    db.staffEvaluation.findMany({
      where: { month, userId: { not: null } },
      include: {
        tasks: true,
        stages: { select: { stage: true, totals: true, data: true } },
        user: { select: { fullName: true, role: true } }
      }
    })
  ])
  const evalByUser = new Map(evals.map((e) => [e.userId!, e]))
  const positions = await db.jobPosition.findMany({
    select: { id: true, name: true, teamQuantities: true }
  })
  const posById = new Map(positions.map((p) => [p.id, p]))

  const out: Candidate[] = []
  const seen = new Set<string>()
  const push = (c: Omit<Candidate, 'subject' | 'rel'>) => {
    const subject: Subject = { userId: c.userId, role: c.role, deptId: c.deptId }
    const rel = relationOf(actor, subject, depts)
    if (!keep(rel)) return
    if (departmentId !== undefined && c.deptId !== departmentId) return
    seen.add(c.userId)
    out.push({ ...c, subject, rel })
  }
  for (const p of profiles) {
    const e = evalByUser.get(p.userId) ?? null
    const deptId = e ? e.departmentId : p.departmentId
    const posId = e ? e.positionId : p.positionId
    push({
      userId: p.userId,
      fullName: e?.fullName ?? p.user.fullName,
      role: p.user.role,
      deptId,
      deptName: e ? e.departmentName : (p.department?.name ?? null),
      positionId: posId,
      positionName: e ? e.positionName : (p.position?.name ?? null),
      teamQuantities: (posId ? posById.get(posId)?.teamQuantities : false) ?? false,
      eval: e
    })
  }
  for (const e of evals) {
    if (seen.has(e.userId!) || !e.user) continue
    // Phiếu của người đã mất hồ sơ nhưng tài khoản còn.
    if (profiles.some((p) => p.userId === e.userId)) continue
    push({
      userId: e.userId!,
      fullName: e.fullName,
      role: e.user.role,
      deptId: e.departmentId,
      deptName: e.departmentName,
      positionId: e.positionId,
      positionName: e.positionName,
      teamQuantities: (e.positionId ? posById.get(e.positionId)?.teamQuantities : false) ?? false,
      eval: e
    })
  }
  const order = (c: Candidate) => (c.deptId ? (depts.get(c.deptId)?.sortOrder ?? 999) : 1000)
  return out.sort((a, b) => order(a) - order(b) || a.fullName.localeCompare(b.fullName, 'vi'))
}
