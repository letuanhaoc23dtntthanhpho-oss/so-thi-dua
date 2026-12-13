import { computeCapabilities, type Capabilities } from '@sotd/shared'
import { sortByNameNumeric } from '../../lib/sort'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'

/** Đọc user kèm lớp / lớp chủ nhiệm / Tổ / lớp trưởng từ DB. Dùng chung cho plugin, `/auth/me` và service. */
export async function loadAuthUser(prisma: PrismaClient, userId: string): Promise<AuthUser | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      status: true,
      isRedFlag: true,
      isDisciplineTeacher: true,
      classId: true,
      rejectCount: true,
      lastRejectedAt: true,
      emailVerifiedAt: true,
      deletedAt: true,
      lockedAt: true,
      googleSub: true,
      passwordHash: true,
      class: { select: { name: true, deletedAt: true } },
      monitorOf: { select: { id: true, deletedAt: true } },
      homeroomClasses: { where: { deletedAt: null }, select: { id: true, name: true } }
    }
  })
  if (!u) return null
  // Đánh giá nhân sự (D-125): chỉ người không phải học sinh mới đọc thêm hồ sơ, tổ phụ trách và phiếu cũ.
  const staff =
    u.role === 'STUDENT'
      ? null
      : await prisma.user.findUnique({
          where: { id: userId },
          select: {
            staffProfile: { select: { departmentId: true, positionId: true } },
            ledDepartments: { where: { deletedAt: null }, select: { id: true } },
            overseenDepartments: { where: { deletedAt: null }, select: { id: true } },
            staffEvaluations: { take: 1, select: { id: true } }
          }
        })
  const { class: cls, monitorOf, homeroomClasses, googleSub, passwordHash, ...base } = u
  const homeroom = sortByNameNumeric(homeroomClasses)
  return {
    ...base,
    hasPassword: passwordHash !== null,
    googleLinked: googleSub !== null,
    className: cls?.name ?? null,
    classDeleted: cls?.deletedAt != null,
    homeroomClasses: homeroom,
    homeroomClassIds: homeroom.map((c) => c.id),
    monitorClassId: monitorOf && monitorOf.deletedAt === null ? monitorOf.id : null,
    staffProfile: staff?.staffProfile ?? null,
    hasStaffEvaluation: (staff?.staffEvaluations.length ?? 0) > 0,
    // Quản trị viên không làm trưởng tổ; người phụ trách phải là Phó hiệu trưởng hoặc Hiệu trưởng.
    ledDepartmentIds: u.role === 'ADMIN' ? [] : (staff?.ledDepartments.map((d) => d.id) ?? []),
    overseenDepartmentIds:
      u.role === 'VICE_PRINCIPAL' || u.role === 'PRINCIPAL'
        ? (staff?.overseenDepartments.map((d) => d.id) ?? [])
        : []
  }
}

export function capabilitiesOf(user: AuthUser): Capabilities {
  return computeCapabilities({
    role: user.role,
    isRedFlag: user.isRedFlag,
    isDisciplineTeacher: user.isDisciplineTeacher,
    homeroomClassIds: user.homeroomClassIds,
    monitorClassId: user.monitorClassId,
    staffEval: {
      hasProfile: user.staffProfile !== null || user.hasStaffEvaluation,
      leadsDepartment: user.ledDepartmentIds.length > 0,
      overseesDepartment: user.overseenDepartmentIds.length > 0
    }
  })
}
