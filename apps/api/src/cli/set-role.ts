import { pathToFileURL } from 'node:url'
import 'dotenv/config'
import { Role as RoleEnum, type Role, type User } from '../generated/prisma/client.js'
import { isTeacherRole, normalizeEmail } from '@sotd/shared'
import { loadEnv } from '../config/env'
import { createPrisma, type PrismaClient } from '../lib/prisma'

export async function setRole(prisma: PrismaClient, email: string, role: Role): Promise<User> {
  const found = await prisma.user.findUnique({
    where: { email: normalizeEmail(email) },
    select: { id: true }
  })
  if (!found) throw new Error('user_not_found')
  return prisma.user.update({
    where: { id: found.id },
    data: { role, ...(!isTeacherRole(role) ? { isDisciplineTeacher: false } : {}) }
  })
}

async function main(): Promise<void> {
  const [email, role] = process.argv.slice(2)
  const roles = Object.values(RoleEnum) as string[]
  if (!email || !role || !roles.includes(role)) {
    console.error(`Cách dùng: pnpm user:set-role <email> <${roles.join('|')}>`)
    process.exitCode = 1
    return
  }
  const prisma = createPrisma(loadEnv().DATABASE_URL)
  try {
    const u = await setRole(prisma, email, role as Role)
    console.log(`Đã đặt vai trò ${u.role} cho ${u.email}`)
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main()
}
