import { pathToFileURL } from 'node:url'
import 'dotenv/config'
import { loadEnv } from '../config/env'
import { createMailer, type Mailer } from '../lib/mailer'
import { createPrisma, type PrismaClient } from '../lib/prisma'

export type NotifyResult = { recipients: number; sent: number; failed: number }

/** Gửi thư văn bản thuần tới mọi Quản trị viên đang ACTIVE (chưa bị xóa). Một thư lỗi không chặn các thư còn lại. */
export async function notifyAdmins(
  prisma: PrismaClient,
  mailer: Mailer,
  subject: string,
  text: string
): Promise<NotifyResult> {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', status: 'ACTIVE', deletedAt: null },
    select: { email: true },
    orderBy: { email: 'asc' }
  })
  let sent = 0
  let failed = 0
  for (const a of admins) {
    try {
      await mailer.send({ to: a.email, subject, text })
      sent++
    } catch (e) {
      failed++
      console.error(`Không gửi được tới ${a.email}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return { recipients: admins.length, sent, failed }
}

async function main(): Promise<void> {
  const [subject, body] = process.argv.slice(2)
  if (!subject || !body) {
    console.error('Cách dùng: pnpm notify:admins "<tiêu đề>" "<nội dung>"')
    process.exitCode = 1
    return
  }
  const env = loadEnv()
  const prisma = createPrisma(env.DATABASE_URL)
  try {
    const r = await notifyAdmins(prisma, createMailer(env), subject, body)
    console.log(`Đã gửi ${r.sent}/${r.recipients} thư tới Quản trị viên`)
    if (r.recipients === 0 || r.sent === 0) process.exitCode = 1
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
