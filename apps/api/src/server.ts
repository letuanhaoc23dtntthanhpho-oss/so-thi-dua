import 'dotenv/config'
import { Role, ROLE_LABEL } from '@sotd/shared'
import { googleConfigWarnings, loadEnv, productionWarnings } from './config/env'
import { createPrisma } from './lib/prisma'
import { createMailer } from './lib/mailer'
import { systemClock } from './lib/clock'
import { LocalDiskStorage } from './lib/storage'
import { createPushSender } from './lib/push'
import { createGoogleOAuth } from './lib/google-oauth'
import { fakeGoogleFromEnv } from './lib/fake-google'
import { createGeminiModel } from './lib/assistant-model'
import { fakeAssistantFromEnv } from './lib/fake-assistant'
import { createNotifier } from './modules/push/notifier'
import { startJobs } from './jobs'
import { buildApp } from './app'

async function main() {
  const env = loadEnv()
  const prisma = createPrisma(env.DATABASE_URL)
  const storage = new LocalDiskStorage({
    rootDir: env.STORAGE_DIR,
    secret: env.FILE_URL_SECRET,
    clock: systemClock
  })
  const push = createPushSender(env)
  const google = fakeGoogleFromEnv() ?? createGoogleOAuth(env)
  const assistant = fakeAssistantFromEnv() ?? createGeminiModel(env)
  const app = await buildApp({
    env,
    prisma,
    mailer: createMailer(env),
    clock: systemClock,
    storage,
    push,
    google,
    assistant
  })
  for (const w of productionWarnings(env)) app.log.warn(w)
  for (const w of googleConfigWarnings(env)) app.log.warn(w)
  if (!google) app.log.info('Đăng nhập Google: tắt (chưa đặt GOOGLE_CLIENT_ID/SECRET)')
  if (!assistant) app.log.info('Trợ lý robot AI: tắt (chưa đặt GEMINI_API_KEY)')
  if (!push.enabled) app.log.info('Web Push: tắt (chưa đặt VAPID_*)')

  const roleNames = Object.values(Role)
    .map((role) => ROLE_LABEL[role])
    .join(', ')
  app.log.info(`Vai trò hệ thống: ${roleNames}`)

  await app.listen({ port: env.PORT, host: '0.0.0.0' })

  const jobs = startJobs({
    prisma,
    clock: systemClock,
    storage,
    notifier: createNotifier({ prisma, push, logger: app.log }),
    logger: app.log
  })
  app.log.info('Job dọn dữ liệu: 00:30 hằng ngày (giờ VN)')
  app.log.info('Job quá giờ chưa về: 5 phút/lần')

  const shutdown = (signal: NodeJS.Signals) => {
    app.log.info(`Nhận ${signal}, đang đóng server...`)
    jobs.stop()
    app.close().then(
      () => process.exit(0),
      (error) => {
        app.log.error(error)
        process.exit(1)
      }
    )
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
