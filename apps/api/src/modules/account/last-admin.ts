import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'

/** Khóa tư vấn dùng chung cho mọi thao tác có thể làm mất một Quản trị viên (đầu transaction). */
export async function lockAdmins(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sotd:admins'))`
}

/** Ném 409 `last_admin` nếu `target` là Quản trị viên hoạt động cuối cùng. Gọi sau `lockAdmins`. */
export async function assertNotLastAdmin(
  tx: Prisma.TransactionClient,
  target: { id: string; role: string; lockedAt: Date | null; deletedAt: Date | null }
): Promise<void> {
  if (target.role !== 'ADMIN' || target.deletedAt !== null || target.lockedAt !== null) return
  const others = await tx.user.count({
    where: { role: 'ADMIN', deletedAt: null, lockedAt: null, id: { not: target.id } }
  })
  if (others === 0) {
    throw new HttpError(
      409,
      'last_admin',
      'Không thể thao tác: hệ thống phải còn ít nhất một Quản trị viên hoạt động'
    )
  }
}
