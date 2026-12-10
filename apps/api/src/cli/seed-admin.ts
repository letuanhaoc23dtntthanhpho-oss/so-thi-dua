import type { Role, User } from '../generated/prisma/client.js'
import { hashPassword } from '../lib/password'
import type { PrismaClient } from '../lib/prisma'
import { normalizeEmail } from '@sotd/shared'

export const DEMO_CLASS_NAMES = ['6A', '7A', '8A', '9A', '10A', '11A', '12A']

export async function seedAdmin(
  prisma: PrismaClient,
  i: { email: string; password: string; fullName: string; role?: Role }
): Promise<User> {
  const email = normalizeEmail(i.email)
  const passwordHash = await hashPassword(i.password)
  const now = new Date()
  const common = {
    fullName: i.fullName,
    role: (i.role ?? 'ADMIN') as Role,
    status: 'ACTIVE' as const,
    emailVerifiedAt: now,
    deletedAt: null,
    passwordHash
  }
  return prisma.user.upsert({ where: { email }, update: common, create: { email, ...common } })
}

export async function seedDemoClasses(prisma: PrismaClient): Promise<void> {
  await prisma.class.createMany({
    data: DEMO_CLASS_NAMES.map((name) => ({ name })),
    skipDuplicates: true
  })
}
