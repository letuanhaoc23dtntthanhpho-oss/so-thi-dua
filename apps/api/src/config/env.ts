import { z } from 'zod'
import { APP_NAME } from '@sotd/shared'

const AI_PROVIDERS = ['gemini', 'claude', 'fake'] as const

const envSchema = z
  .object({
    AI_PROVIDER: z.enum(AI_PROVIDERS).default('fake'),
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1),
    APP_ORIGIN: z.string().default('http://localhost:5173'),
    OTP_SECRET: z.string().min(16),
    STORAGE_DIR: z.string().min(1).default('./.data/files'),
    FILE_URL_SECRET: z.string().min(32),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.string().default(`${APP_NAME} <no-reply@sotd.local>`),
    SEED_ADMIN_EMAIL: z.string().min(1).optional(),
    SEED_ADMIN_PASSWORD: z.string().min(6).optional(),
    SEED_ADMIN_NAME: z.string().min(1).default('Quản trị viên'),
    SEED_PRINCIPAL_EMAIL: z.string().min(1).optional(),
    SEED_PRINCIPAL_PASSWORD: z.string().min(6).optional(),
    SEED_PRINCIPAL_NAME: z.string().min(1).default('Hiệu trưởng'),
    SEED_DEMO_CLASSES: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    VAPID_SUBJECT: z.string().min(1).optional(),
    SESSION_COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    MAIL_OUTBOX_DIR: z.string().min(1).optional(),
    PRIVACY_CONTACT: z.string().trim().min(1).max(200).optional()
  })
  .superRefine((env, ctx) => {
    if (env.AI_PROVIDER === 'gemini' && !env.GEMINI_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GEMINI_API_KEY'],
        message: 'AI_PROVIDER=gemini cần GEMINI_API_KEY'
      })
    }
    if (env.AI_PROVIDER === 'claude' && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['ANTHROPIC_API_KEY'],
        message: 'AI_PROVIDER=claude cần ANTHROPIC_API_KEY'
      })
    }
    if (Boolean(env.VAPID_PUBLIC_KEY) !== Boolean(env.VAPID_PRIVATE_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: [env.VAPID_PUBLIC_KEY ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'],
        message: 'Cần đặt đủ VAPID_PUBLIC_KEY và VAPID_PRIVATE_KEY'
      })
    } else if (
      env.VAPID_PUBLIC_KEY &&
      !(env.VAPID_SUBJECT?.startsWith('mailto:') || env.VAPID_SUBJECT?.startsWith('https://'))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['VAPID_SUBJECT'],
        message: 'VAPID_SUBJECT phải bắt đầu bằng mailto: hoặc https://'
      })
    }
    if (env.NODE_ENV === 'production') {
      if (!env.SESSION_COOKIE_SECURE) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_COOKIE_SECURE'],
          message: 'Production cần SESSION_COOKIE_SECURE=true'
        })
      }
      if (!env.SMTP_HOST) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_HOST'],
          message: 'Production cần SMTP_HOST (không in mã OTP ra log)'
        })
      }
      if (env.MAIL_OUTBOX_DIR) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_OUTBOX_DIR'],
          message: 'MAIL_OUTBOX_DIR chỉ dùng khi chạy e2e'
        })
      }
      for (const name of ['OTP_SECRET', 'FILE_URL_SECRET'] as const) {
        const value = env[name]
        if (value.length < 32 || /dev|test|change-me/i.test(value)) {
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message: `${name} phải là chuỗi ngẫu nhiên dài ít nhất 32 ký tự`
          })
        }
      }
    }
  })

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source)
}

/** Cảnh báo khi khởi động ở production (không chặn). */
export function productionWarnings(env: Env): string[] {
  if (env.NODE_ENV !== 'production') return []
  const out: string[] = []
  if (env.AI_PROVIDER === 'gemini') {
    out.push(
      'AI_PROVIDER=gemini: điều khoản Gemini không cho dùng với người dưới 18 tuổi — chuyển sang claude trước khi học sinh dùng thật (D-17)'
    )
  }
  if (env.AI_PROVIDER === 'fake') out.push('AI_PROVIDER=fake: chấm AI đang ở chế độ thử')
  return out
}
