import type { Prisma } from '../../generated/prisma/client.js'

/** Giải phóng mọi chức vụ của một người (GVCN, Lớp trưởng, Tổ trưởng, thành viên Tổ). Gọi trong transaction. */
export async function releaseRoles(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.class.updateMany({
    where: { homeroomTeacherId: userId },
    data: { homeroomTeacherId: null }
  })
  await tx.class.updateMany({ where: { monitorId: userId }, data: { monitorId: null } })
  await tx.department.updateMany({ where: { leaderId: userId }, data: { leaderId: null } })
  await tx.user.update({
    where: { id: userId },
    data: { departmentId: null, isDisciplineTeacher: false }
  })
}
