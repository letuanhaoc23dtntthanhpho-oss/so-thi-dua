import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MAIL_DIR } from './env'

type Mail = { to: string; subject: string; text: string; sentAt: string }

function listMails(): Mail[] {
  let files: string[] = []
  try {
    files = readdirSync(MAIL_DIR).filter((f) => f.endsWith('.json'))
  } catch {
    return []
  }
  const out: Mail[] = []
  for (const f of files) {
    try {
      out.push(JSON.parse(readFileSync(join(MAIL_DIR, f), 'utf8')) as Mail)
    } catch {
      // file đang được ghi dở — bỏ qua, lần thăm dò sau sẽ đọc lại
    }
  }
  return out
}

export async function readLatestMail(
  to: string,
  subjectStartsWith: string,
  o: { sinceMs?: number; timeoutMs?: number } = {}
): Promise<{ subject: string; text: string }> {
  const sinceMs = o.sinceMs ?? 0
  const deadline = Date.now() + (o.timeoutMs ?? 10_000)
  for (;;) {
    const hits = listMails()
      .filter(
        (m) =>
          m.to.toLowerCase() === to.toLowerCase() &&
          m.subject.startsWith(subjectStartsWith) &&
          Date.parse(m.sentAt) >= sinceMs
      )
      .sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt))
    if (hits[0]) return { subject: hits[0].subject, text: hits[0].text }
    if (Date.now() > deadline) {
      const have = listMails().map((m) => `${m.to} | ${m.subject}`)
      throw new Error(
        `Không thấy thư tới ${to} với tiêu đề bắt đầu "${subjectStartsWith}". Hiện có: ${JSON.stringify(have)}`
      )
    }
    await new Promise((r) => setTimeout(r, 200))
  }
}

export function extractCode(text: string): string {
  const m = /\b(\d{6})\b/.exec(text)
  if (!m?.[1]) throw new Error(`Không tìm thấy mã 6 chữ số trong thư: ${text}`)
  return m[1]
}
