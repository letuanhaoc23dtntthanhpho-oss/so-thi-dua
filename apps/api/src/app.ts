import Fastify, { type FastifyInstance } from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider
} from 'fastify-type-provider-zod'
import type { Env } from './config/env'
import type { PrismaClient } from './lib/prisma'
import { errorsPlugin } from './plugins/errors'
import { csrfPlugin } from './plugins/csrf'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import type { Clock } from './lib/clock'
import type { Mailer } from './lib/mailer'
import type { ObjectStorage } from './lib/storage'
import { filesRoutes } from './modules/files/files.routes'
import { authPlugin } from './plugins/auth'
import { createSessionService } from './modules/auth/session.service'
import { createOtpService } from './modules/auth/otp.service'
import { createSignupService } from './modules/auth/signup.service'
import { createAuthService } from './modules/auth/auth.service'
import { authRoutes, providersRoutes } from './modules/auth/auth.routes'
import type { GoogleOAuth } from './lib/google-oauth'
import { googleRoutes } from './modules/auth/google.routes'
import { requestLogSerializer } from './lib/log-serializers'
import { createAccountService } from './modules/account/account.service'
import { accountRoutes } from './modules/account/account.routes'
import { publicRoutes } from './modules/public/public.routes'
import { createCriteriaService } from './modules/criteria/criteria.service'
import { criteriaRoutes } from './modules/criteria/criteria.routes'
import { createScoringConfigService } from './modules/scoring-config/scoring-config.service'
import { scoringConfigRoutes } from './modules/scoring-config/scoring-config.routes'
import { healthRoutes } from './modules/health/health.routes'
import { createAdminUserService } from './modules/admin-users/admin-users.service'
import { adminUserRoutes } from './modules/admin-users/admin-users.routes'
import { createClassService } from './modules/classes/classes.service'
import { classesRoutes } from './modules/classes/classes.routes'
import { createUserApprovalService } from './modules/approvals/user-approvals.service'
import { approvalsRoutes } from './modules/approvals/approvals.routes'
import { createStudentService } from './modules/students/students.service'
import { studentRoutes } from './modules/students/students.routes'
import { createDisciplineTeacherService } from './modules/discipline-teachers/discipline-teachers.service'
import { disciplineTeacherRoutes } from './modules/discipline-teachers/discipline-teachers.routes'

import { createStudentProfileService } from './modules/student-profiles/student-profiles.service'
import { studentProfileRoutes } from './modules/student-profiles/student-profiles.routes'
import { importRoutes } from './modules/import/import.routes'
import { scoringRoutes } from './modules/scoring/scoring.routes'
import { resultsRoutes } from './modules/results/results.routes'
import { appealsRoutes } from './modules/appeals/appeals.routes'
import { reportsRoutes } from './modules/reports/reports.routes'
import { timetableRoutes } from './modules/timetable/timetable.routes'
import { announcementsRoutes } from './modules/announcements/announcements.routes'
import {
  createAttachmentPreviews,
  type AttachmentPreviews
} from './modules/announcements/attachment-previews'
import type { OfficeConverter } from './lib/office-converter'
import { leaveRoutes } from './modules/leave/leave.routes'
import { createStaffEvalConfigService } from './modules/staff-eval/config.service'
import { staffEvalConfigRoutes } from './modules/staff-eval/config.routes'
import { evaluationRoutes } from './modules/staff-eval/evaluations.routes'
import { summaryRoutes } from './modules/staff-eval/summaries.routes'
import { staffEvalAppealRoutes } from './modules/staff-eval/appeals.routes'
import type { PushSender } from './lib/push'
import type { AssistantModel } from './lib/assistant-model'
import { createAssistantService } from './modules/assistant/assistant.service'
import { loadKnowledge } from './modules/assistant/knowledge'
import { assistantRoutes } from './modules/assistant/assistant.routes'
import { createNotifier } from './modules/push/notifier'
import { pushRoutes } from './modules/push/push.routes'

export type RouteInfo = { method: string; url: string }

declare module 'fastify' {
  interface FastifyInstance {
    routeTable: RouteInfo[]
    attachmentPreviews: AttachmentPreviews
  }
}

export type AppDeps = {
  env: Env
  prisma: PrismaClient
  mailer: Mailer
  clock: Clock
  storage: ObjectStorage
  push: PushSender
  /** null/undefined = đăng nhập Google tắt. */
  google?: GoogleOAuth | null
  /** null/undefined = trợ lý robot tắt (route trả 404 `assistant_disabled`). */
  assistant?: AssistantModel | null
  /** null/undefined = không chuyển Word/Excel/PowerPoint sang PDF (D-128). */
  officeConverter?: OfficeConverter | null
  /** Chỉ test: bắt log (bật log mức info khi NODE_ENV=test). */
  logStream?: NodeJS.WritableStream
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: deps.env.TRUST_PROXY,
    logger: deps.logStream
      ? { level: 'info', stream: deps.logStream, serializers: { req: requestLogSerializer } }
      : deps.env.NODE_ENV === 'test'
        ? false
        : {
            redact: ['req.headers.authorization', 'req.headers.cookie'],
            serializers: { req: requestLogSerializer }
          }
  }).withTypeProvider<ZodTypeProvider>()

  const routes: RouteInfo[] = []
  app.decorate('routeTable', routes)
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) routes.push({ method, url: route.url })
  })

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  errorsPlugin(app)
  csrfPlugin(app)

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' }
  })
  await app.register(cookie)
  await app.register(rateLimit, { global: false })

  const sessions = createSessionService({ prisma: deps.prisma, clock: deps.clock })
  const otp = createOtpService({
    prisma: deps.prisma,
    mailer: deps.mailer,
    clock: deps.clock,
    secret: deps.env.OTP_SECRET
  })
  const signup = createSignupService({
    prisma: deps.prisma,
    mailer: deps.mailer,
    clock: deps.clock,
    secret: deps.env.OTP_SECRET
  })
  const auth = createAuthService({
    prisma: deps.prisma,
    clock: deps.clock,
    sessions,
    otp,
    signup,
    mailer: deps.mailer
  })
  const account = createAccountService({ prisma: deps.prisma, clock: deps.clock, sessions })
  authPlugin(app, {
    prisma: deps.prisma,
    sessions,
    cookieSecure: deps.env.SESSION_COOKIE_SECURE
  })
  // Dùng bởi các module gửi thông báo.
  const notifier = createNotifier({
    prisma: deps.prisma,
    push: deps.push,
    logger: { warn: (o, m) => app.log.warn(o, m) }
  })

  const previews = createAttachmentPreviews({
    prisma: deps.prisma,
    storage: deps.storage,
    converter: deps.officeConverter ?? null,
    logger: {
      info: (o, m) => app.log.info(o, m),
      warn: (o, m) => app.log.warn(o, m)
    }
  })
  app.decorate('attachmentPreviews', previews)

  app.addHook('onClose', async () => {
    await previews.stop()
    await deps.prisma.$disconnect()
  })

  await app.register(healthRoutes(deps), { prefix: '/api/v1' })
  await app.register(pushRoutes({ prisma: deps.prisma, push: deps.push, clock: deps.clock }), {
    prefix: '/api/v1'
  })
  await app.register(
    providersRoutes({
      google: deps.google != null,
      assistant: deps.assistant != null,
      assistantAudience: deps.env.ASSISTANT_AUDIENCE
    }),
    { prefix: '/api/v1' }
  )
  await app.register(authRoutes({ env: deps.env, auth, signup, clock: deps.clock }), {
    prefix: '/api/v1'
  })
  await app.register(
    googleRoutes({
      env: deps.env,
      prisma: deps.prisma,
      clock: deps.clock,
      sessions,
      signup,
      google: deps.google ?? null
    }),
    { prefix: '/api/v1' }
  )
  await app.register(accountRoutes({ auth, account }), { prefix: '/api/v1' })
  await app.register(publicRoutes(deps), { prefix: '/api/v1' })
  await app.register(
    adminUserRoutes({
      adminUsers: createAdminUserService({ prisma: deps.prisma, clock: deps.clock, sessions }),
      clock: deps.clock
    }),
    { prefix: '/api/v1' }
  )
  await app.register(
    classesRoutes({
      clock: deps.clock,
      classes: createClassService({
        prisma: deps.prisma,
        clock: deps.clock,
        mailer: deps.mailer,
        sessions,
        logger: { warn: (obj, msg) => app.log.warn(obj, msg) }
      })
    }),
    { prefix: '/api/v1' }
  )
  await app.register(
    approvalsRoutes({
      users: createUserApprovalService({ prisma: deps.prisma, clock: deps.clock, notifier }),
      clock: deps.clock
    }),
    { prefix: '/api/v1' }
  )
  const criteriaService = createCriteriaService({ prisma: deps.prisma })
  await app.register(criteriaRoutes({ criteria: criteriaService, clock: deps.clock }), {
    prefix: '/api/v1'
  })
  await app.register(
    scoringConfigRoutes({
      config: createScoringConfigService({ prisma: deps.prisma }),
      criteria: criteriaService,
      clock: deps.clock
    }),
    { prefix: '/api/v1' }
  )
  await app.register(
    studentRoutes({
      students: createStudentService({ prisma: deps.prisma }),
      clock: deps.clock
    }),
    {
      prefix: '/api/v1'
    }
  )
  await app.register(
    studentProfileRoutes({
      profiles: createStudentProfileService({ prisma: deps.prisma }),
      clock: deps.clock
    }),
    { prefix: '/api/v1' }
  )
  await app.register(
    disciplineTeacherRoutes({
      disciplineTeachers: createDisciplineTeacherService({ prisma: deps.prisma }),
      clock: deps.clock
    }),
    { prefix: '/api/v1' }
  )
  await app.register(
    filesRoutes({ storage: deps.storage, secret: deps.env.FILE_URL_SECRET, clock: deps.clock }),
    { prefix: '/api/v1' }
  )
  await app.register(importRoutes({ prisma: deps.prisma, clock: deps.clock, notifier }), {
    prefix: '/api/v1'
  })
  await app.register(
    scoringRoutes({
      prisma: deps.prisma,
      clock: deps.clock,
      storage: deps.storage,
      logger: { warn: (o, m) => app.log.warn(o, m) }
    }),
    { prefix: '/api/v1' }
  )

  await app.register(
    resultsRoutes({ prisma: deps.prisma, clock: deps.clock, storage: deps.storage }),
    { prefix: '/api/v1' }
  )

  await app.register(
    appealsRoutes({
      prisma: deps.prisma,
      clock: deps.clock,
      storage: deps.storage,
      notifier,
      logger: { warn: (o, m) => app.log.warn(o, m) }
    }),
    { prefix: '/api/v1' }
  )

  await app.register(reportsRoutes({ prisma: deps.prisma, clock: deps.clock }), {
    prefix: '/api/v1'
  })

  await app.register(timetableRoutes({ prisma: deps.prisma, clock: deps.clock, notifier }), {
    prefix: '/api/v1'
  })

  await app.register(
    announcementsRoutes({
      prisma: deps.prisma,
      clock: deps.clock,
      notifier,
      storage: deps.storage,
      previews
    }),
    { prefix: '/api/v1' }
  )

  await app.register(leaveRoutes({ prisma: deps.prisma, clock: deps.clock, notifier }), {
    prefix: '/api/v1'
  })

  await app.register(evaluationRoutes({ prisma: deps.prisma, clock: deps.clock, notifier }), {
    prefix: '/api/v1'
  })

  await app.register(summaryRoutes({ prisma: deps.prisma, clock: deps.clock, notifier }), {
    prefix: '/api/v1'
  })

  await app.register(staffEvalAppealRoutes({ prisma: deps.prisma, clock: deps.clock, notifier }), {
    prefix: '/api/v1'
  })

  await app.register(
    staffEvalConfigRoutes({
      config: createStaffEvalConfigService({ prisma: deps.prisma, clock: deps.clock, notifier })
    }),
    { prefix: '/api/v1' }
  )

  await app.register(
    assistantRoutes({
      env: deps.env,
      clock: deps.clock,
      assistant: deps.assistant
        ? createAssistantService({
            model: deps.assistant,
            knowledge: loadKnowledge({
              file: deps.env.ASSISTANT_KNOWLEDGE_FILE,
              warn: (msg) => app.log.warn(msg)
            }),
            logger: { warn: (o, m) => app.log.warn(o, m) }
          })
        : null
    }),
    { prefix: '/api/v1' }
  )

  return app
}
