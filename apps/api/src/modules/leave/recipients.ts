import type { PrismaClient } from '../../lib/prisma'

const ADMIN_ROLES = ['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'] as const
const live = { status: 'ACTIVE', deletedAt: null, lockedAt: null } as const

export async function activeAdminIds(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.user.findMany({
    where: { role: { in: [...ADMIN_ROLES] }, ...live },
    select: { id: true }
  })
  return rows.map((r) => r.id)
}

export async function homeroomIdOf(
  prisma: PrismaClient,
  classId: string | null
): Promise<string | null> {
  if (!classId) return null
  const c = await prisma.class.findUnique({
    where: { id: classId },
    select: {
      homeroomTeacher: { select: { id: true, status: true, deletedAt: true, lockedAt: true } }
    }
  })
  const t = c?.homeroomTeacher
  return t && t.status === 'ACTIVE' && t.deletedAt === null && t.lockedAt === null ? t.id : null
}

/** GVCN; lớp không có GVCN hợp lệ ⇒ Quản lý. */
export async function homeroomOrAdminIds(
  prisma: PrismaClient,
  classId: string | null
): Promise<string[]> {
  const h = await homeroomIdOf(prisma, classId)
  return h ? [h] : activeAdminIds(prisma)
}

/** GVCN + mọi Quản lý, bỏ trùng. */
export async function homeroomAndAdminIds(
  prisma: PrismaClient,
  classId: string | null
): Promise<string[]> {
  const [h, admins] = await Promise.all([homeroomIdOf(prisma, classId), activeAdminIds(prisma)])
  return [...new Set([...(h ? [h] : []), ...admins])]
}
