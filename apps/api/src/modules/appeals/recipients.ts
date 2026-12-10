import { TEACHER_ROLES } from '@sotd/shared'
import type { PrismaClient } from '../../lib/prisma'

/** Mọi GV phụ trách nề nếp đang hoạt động (D-50). */
export async function disciplineTeacherIds(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: {
      role: { in: [...TEACHER_ROLES] },
      isDisciplineTeacher: true,
      status: 'ACTIVE',
      deletedAt: null,
      lockedAt: null
    },
    select: { id: true }
  })
  return rows.map((r) => r.id)
}

/** Phía gửi: người gửi + GVCN + Lớp trưởng của lớp chụp lúc gửi, bỏ trùng. */
export async function appealSubmitterSideIds(
  prisma: PrismaClient,
  a: { submittedById: string | null; classId: string | null }
): Promise<string[]> {
  const ids = new Set<string>()
  if (a.submittedById) ids.add(a.submittedById)
  if (a.classId) {
    const c = await prisma.class.findUnique({
      where: { id: a.classId },
      select: { homeroomTeacherId: true, monitorId: true }
    })
    if (c?.homeroomTeacherId) ids.add(c.homeroomTeacherId)
    if (c?.monitorId) ids.add(c.monitorId)
  }
  return [...ids]
}
