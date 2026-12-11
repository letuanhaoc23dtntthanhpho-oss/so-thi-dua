import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from '../config/env'

export type GoogleIdentity = {
  sub: string
  email: string
  emailVerified: boolean
  name: string | null
}

export interface GoogleOAuth {
  authUrl(p: { state: string; nonce: string; codeChallenge: string; redirectUri: string }): string
  exchange(p: {
    code: string
    codeVerifier: string
    redirectUri: string
    nonce: string
  }): Promise<GoogleIdentity>
}

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const FETCH_TIMEOUT_MS = 10_000

/** null khi thiếu GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET (tính năng tắt). */
export function createGoogleOAuth(
  env: Pick<Env, 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>
): GoogleOAuth | null {
  const clientId = env.GOOGLE_CLIENT_ID
  const clientSecret = env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret) return null
  const jwks = createRemoteJWKSet(new URL(JWKS_URL))

  return {
    authUrl({ state, nonce, codeChallenge, redirectUri }) {
      const u = new URL(AUTH_ENDPOINT)
      u.searchParams.set('client_id', clientId)
      u.searchParams.set('redirect_uri', redirectUri)
      u.searchParams.set('response_type', 'code')
      u.searchParams.set('scope', 'openid email profile')
      u.searchParams.set('state', state)
      u.searchParams.set('nonce', nonce)
      u.searchParams.set('code_challenge', codeChallenge)
      u.searchParams.set('code_challenge_method', 'S256')
      u.searchParams.set('prompt', 'select_account')
      return u.toString()
    },

    async exchange({ code, codeVerifier, redirectUri, nonce }) {
      const res = await fetch(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: codeVerifier
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      if (!res.ok) throw new Error(`Google token endpoint trả ${res.status}`)
      const body = (await res.json()) as { id_token?: unknown }
      if (typeof body.id_token !== 'string') throw new Error('Google không trả id_token')
      const { payload } = await jwtVerify(body.id_token, jwks, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: clientId
      })
      if (payload.nonce !== nonce) throw new Error('nonce không khớp')
      if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
        throw new Error('id_token thiếu sub/email')
      }
      return {
        sub: payload.sub,
        email: payload.email,
        emailVerified: payload.email_verified === true || payload.email_verified === 'true',
        name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : null
      }
    }
  }
}
