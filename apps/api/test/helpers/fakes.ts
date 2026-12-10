import type { MailMessage, Mailer } from '../../src/lib/mailer'

export class FakeMailer implements Mailer {
  sent: MailMessage[] = []

  async send(m: MailMessage): Promise<void> {
    this.sent.push(m)
  }

  /** Mã 6 chữ số trong thư gần nhất gửi tới `email`. */
  lastCodeFor(email: string): string | undefined {
    const m = this.sent.findLast((x) => x.to === email)
    return m ? /\b(\d{6})\b/.exec(m.text)?.[1] : undefined
  }
}
