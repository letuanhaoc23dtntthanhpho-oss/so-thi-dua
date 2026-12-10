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
      autoScore: true,
      rejectCount: true,
      lastRejectedAt: true,
      emailVerifiedAt: true,
      deletedAt: true,
      lockedAt: true,
      class: { select: { name: true, deletedAt: true } },
      department: { select: { id: true, name: true } },
      leadsDepartment: { select: { id: true } },
      monitorOf: { select: { id: true, deletedAt: true } },
      homeroomClasses: { where: { deletedAt: null }, select: { id: true, name: true } }
    }
  })
  if (!u) return null
  const { class: cls, department, leadsDepartment, monitorOf, homeroomClasses, ...base } = u
  const homeroom = sortByNameNumeric(homeroomClasses)
  return {
    ...base,
    className: cls?.name ?? null,
    classDeleted: cls?.deletedAt != null,
    homeroomClasses: homeroom,
    homeroomClassIds: homeroom.map((c) => c.id),
    department,
    leadDepartmentId: leadsDepartment?.id ?? null,
    monitorClassId: monitorOf && monitorOf.deletedAt === null ? monitorOf.id : null
  }
}

export function capabilitiesOf(user: AuthUser): Capabilities {
  return computeCapabilities({
    role: user.role,
    isRedFlag: user.isRedFlag,
    isDisciplineTeacher: user.isDisciplineTeacher,
    homeroomClassIds: user.homeroomClassIds,
    leadDepartmentId: user.leadDepartmentId,
    monitorClassId: user.monitorClassId
  })
}
