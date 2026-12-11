import type { MailMessage, Mailer } from '../../src/lib/mailer'
import type { GoogleIdentity, GoogleOAuth } from '../../src/lib/google-oauth'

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

export class FakeGoogle implements GoogleOAuth {
  next: GoogleIdentity | Error = {
    sub: 'g-sub-1',
    email: 'google.user@test.vn',
    emailVerified: true,
    name: 'Người Dùng Google'
  }
  lastNonce: string | null = null
  lastRedirectUri: string | null = null

  authUrl(p: { state: string; nonce: string; codeChallenge: string; redirectUri: string }): string {
    this.lastNonce = p.nonce
    this.lastRedirectUri = p.redirectUri
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    u.searchParams.set('response_type', 'code')
    u.searchParams.set('state', p.state)
    u.searchParams.set('nonce', p.nonce)
    u.searchParams.set('code_challenge', p.codeChallenge)
    u.searchParams.set('code_challenge_method', 'S256')
    u.searchParams.set('prompt', 'select_account')
    u.searchParams.set('redirect_uri', p.redirectUri)
    return u.toString()
  }

  async exchange(p: {
    code: string
    codeVerifier: string
    redirectUri: string
    nonce: string
  }): Promise<GoogleIdentity> {
    if (p.code !== 'ok-code') throw new Error('invalid_grant')
    if (!p.codeVerifier) throw new Error('missing code_verifier')
    if (p.nonce !== this.lastNonce) throw new Error('nonce mismatch')
    if (this.next instanceof Error) throw this.next
    return this.next
  }
}
