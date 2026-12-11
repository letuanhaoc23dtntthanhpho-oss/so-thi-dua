import { randomUUID } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import nodemailer from 'nodemailer'
import type { Env } from '../config/env'

export type MailMessage = { to: string; subject: string; text: string }

export interface Mailer {
  send(m: MailMessage): Promise<void>
}

/** Mailer cho dev: in thư (kèm mã OTP) ra console thay vì gửi đi. */
export function createConsoleMailer(log: (line: string) => void = console.log): Mailer {
  return {
    async send(m) {
      log(`\n[mail dev] Tới: ${m.to}\n[mail dev] Tiêu đề: ${m.subject}\n${m.text}\n`)
    }
  }
}

/** e2e: ghi mỗi thư thành một file JSON trong dir để test đọc mã OTP. */
export function createFileOutboxMailer(dir: string): Mailer {
  return {
    async send(m) {
      await mkdir(dir, { recursive: true })
      const name = `${Date.now()}-${randomUUID()}`
      const tmp = join(dir, `${name}.tmp`)
      await writeFile(tmp, JSON.stringify({ ...m, sentAt: new Date().toISOString() }), 'utf8')
      await rename(tmp, join(dir, `${name}.json`))
    }
  }
}

/** MAIL_OUTBOX_DIR ⇒ file (e2e); SMTP_HOST ⇒ SMTP; không có ⇒ console (chỉ dev). */
export function createMailer(env: Env): Mailer {
  if (env.MAIL_OUTBOX_DIR) return createFileOutboxMailer(env.MAIL_OUTBOX_DIR)
  return env.SMTP_HOST ? createSmtpMailer(env) : createConsoleMailer()
}

/** Thời gian chờ SMTP: mặc định nodemailer là 2 phút ⇒ yêu cầu đăng ký treo lâu khi máy chủ thư chập chờn. */
export const SMTP_TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 30_000
} as const

/**
 * Giữ 1 kết nối SMTP và gửi lần lượt các thư trên đó: máy chủ thư iNET chỉ cho mỗi IP mở 10 kết nối mới/phút,
 * mở kết nối riêng cho từng mã xác minh sẽ bị từ chối khi nhiều người đăng ký cùng lúc.
 */
export const SMTP_POOL = { pool: true, maxConnections: 1, maxMessages: 100 } as const

/** Lỗi mạng/kết nối thoáng qua ⇒ đáng thử lại; lỗi đăng nhập, địa chỉ nhận sai… thì không. */
const RETRYABLE = new Set(['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNRESET', 'EDNS', 'ECONNREFUSED'])

type SmtpTransport = { sendMail(o: { from: string; to: string; subject: string; text: string }): Promise<unknown> }

export function createSmtpMailer(env: Env, transport?: SmtpTransport): Mailer {
  const t: SmtpTransport =
    transport ??
    nodemailer.createTransport({
      host: env.SMTP_HOST ?? 'localhost',
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } : undefined,
      ...SMTP_TIMEOUTS,
      ...SMTP_POOL
    })
  return {
    async send(m) {
      const mail = { from: env.MAIL_FROM, to: m.to, subject: m.subject, text: m.text }
      try {
        await t.sendMail(mail)
      } catch (e) {
        const code = (e as { code?: unknown }).code
        if (typeof code !== 'string' || !RETRYABLE.has(code)) throw e
        await t.sendMail(mail)
      }
    }
  }
}
