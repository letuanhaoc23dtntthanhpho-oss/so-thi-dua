import { z } from 'zod'
import { APP_NAME } from '@sotd/shared'

/** Giá trị rỗng (KEY=) coi như chưa đặt: deploy xóa mật khẩu SEED_* khỏi .env sau khi seed xong. */
const blankToUndefined = (v: unknown) => (v === '' ? undefined : v)

const envSchema = z
  .object({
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
    SEED_ADMIN_PASSWORD: z.preprocess(blankToUndefined, z.string().min(6).optional()),
    SEED_ADMIN_NAME: z.string().min(1).default('Quản trị viên'),
    SEED_PRINCIPAL_EMAIL: z.string().min(1).optional(),
    SEED_PRINCIPAL_PASSWORD: z.preprocess(blankToUndefined, z.string().min(6).optional()),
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
    ALLOW_DEMO_IN_PRODUCTION: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    GOOGLE_CLIENT_ID: z.preprocess(blankToUndefined, z.string().min(1).optional()),
    GOOGLE_CLIENT_SECRET: z.preprocess(blankToUndefined, z.string().min(1).optional()),
    /** Địa chỉ Gotenberg (chuyển Word/Excel/PowerPoint sang PDF, D-128). Không có = tắt. */
    GOTENBERG_URL: z.preprocess(blankToUndefined, z.url().optional()),
    MAIL_OUTBOX_DIR: z.string().min(1).optional(),
    PRIVACY_CONTACT: z.string().trim().min(1).max(200).optional(),
    /** Trần gửi OTP (đăng ký + gửi lại) mỗi IP + email mỗi 24 giờ — bảo vệ hạn mức hộp thư miễn phí. */
    OTP_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
    /** Trần đăng nhập THẤT BẠI mỗi IP mỗi 15 phút (mọi email). Test nới ra vì dùng chung một app/IP. */
    LOGIN_IP_LIMIT_MAX: z.coerce.number().int().positive().default(300),
    /** Trần lượt start/callback Google mỗi IP mỗi 15 phút (cả trường có thể dùng chung một IP). */
    GOOGLE_OAUTH_LIMIT_MAX: z.coerce.number().int().positive().default(300),
    /** Khóa Gemini (bí mật, chỉ ở .env của máy chủ). Không có khóa = tắt trợ lý robot. */
    GEMINI_API_KEY: z.preprocess(blankToUndefined, z.string().min(1).optional()),
    GEMINI_MODEL: z.preprocess(blankToUndefined, z.string().min(1).default('gemini-flash-lite-latest')),
    /** Nhà cung cấp mô hình trợ lý; chừa chỗ cho nhà cung cấp khác sau này (chưa làm). */
    ASSISTANT_PROVIDER: z.preprocess(blankToUndefined, z.enum(['gemini']).default('gemini')),
    /** Trần số câu hỏi trợ lý mỗi ngày VN (cả hệ thống) — bảo vệ hạn mức miễn phí của Gemini. */
    ASSISTANT_DAILY_LIMIT: z.coerce.number().int().positive().default(1000),
    /**
     * Ai được dùng trợ lý. `staff` (mặc định) = chỉ người đã đăng nhập, ACTIVE, không phải học sinh —
     * vì điều khoản Gemini API yêu cầu người dùng từ 18 tuổi (D-123). `all` = cả khách và học sinh.
     */
    ASSISTANT_AUDIENCE: z.preprocess(blankToUndefined, z.enum(['staff', 'all']).default('staff')),
    /** Tệp tri thức khác để chủ web sửa trên VPS không cần build lại. */
    ASSISTANT_KNOWLEDGE_FILE: z.preprocess(blankToUndefined, z.string().min(1).optional())
  })
  .superRefine((env, ctx) => {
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
/** Cảnh báo khi chỉ đặt một trong hai biến Google (Google vẫn tắt). */
export function googleConfigWarnings(
  env: Pick<Env, 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>
): string[] {
  if (Boolean(env.GOOGLE_CLIENT_ID) === Boolean(env.GOOGLE_CLIENT_SECRET)) return []
  return [
    'Chỉ đặt một trong GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET: đăng nhập Google vẫn TẮT, hãy đặt đủ cả hai'
  ]
}

export function productionWarnings(env: Env): string[] {
  if (env.NODE_ENV !== 'production') return []
  return []
}
