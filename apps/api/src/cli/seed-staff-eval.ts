import { pathToFileURL } from 'node:url'
import 'dotenv/config'
import { loadEnv } from '../config/env'
import { createPrisma } from '../lib/prisma'
import { seedStaffEvalCatalog } from '../seeds/staff-eval-seed'

// Nạp 5 tổ, 17 vị trí việc làm và danh mục công việc quy đổi cho Đánh giá nhân sự.
// Chạy lại an toàn: không ghi đè dữ liệu đã sửa, không khôi phục dữ liệu đã xóa.
async function main(): Promise<void> {
  const env = loadEnv()
  const prisma = createPrisma(env.DATABASE_URL)
  try {
    const r = await seedStaffEvalCatalog(prisma)
    console.log(`Đã tạo mới: ${r.departments} tổ, ${r.positions} vị trí, ${r.workItems} việc.`)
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
