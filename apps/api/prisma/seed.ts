import 'dotenv/config'
import { loadEnv } from '../src/config/env'
import { seedAdmin, seedDemoClasses } from '../src/cli/seed-admin'
import { createPrisma } from '../src/lib/prisma'

const env = loadEnv()
const prisma = createPrisma(env.DATABASE_URL)
try {
  if (env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
    const u = await seedAdmin(prisma, {
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
      fullName: env.SEED_ADMIN_NAME,
      role: 'ADMIN'
    })
    console.log(`Đã tạo/cập nhật Quản trị viên: ${u.email}`)
  } else {
    console.log('Bỏ qua tạo Quản trị viên (thiếu SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD)')
  }
  if (env.SEED_PRINCIPAL_EMAIL && env.SEED_PRINCIPAL_PASSWORD) {
    const u = await seedAdmin(prisma, {
      email: env.SEED_PRINCIPAL_EMAIL,
      password: env.SEED_PRINCIPAL_PASSWORD,
      fullName: env.SEED_PRINCIPAL_NAME,
      role: 'PRINCIPAL'
    })
    console.log(`Đã tạo/cập nhật Hiệu trưởng: ${u.email}`)
  } else {
    console.log('Bỏ qua tạo Hiệu trưởng (thiếu SEED_PRINCIPAL_EMAIL/SEED_PRINCIPAL_PASSWORD)')
  }
  if (env.SEED_DEMO_CLASSES) {
    await seedDemoClasses(prisma)
    console.log('Đã tạo lớp mẫu')
  }
} finally {
  await prisma.$disconnect()
}
