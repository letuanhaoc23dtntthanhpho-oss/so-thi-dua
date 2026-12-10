import { sendNotification } from 'web-push'
import type { PushSender, PushSendResult, PushTarget } from './types'

export const PUSH_TTL_S = 86_400
export const PUSH_TIMEOUT_MS = 10_000

export type WebPushOptions = {
  vapidDetails: { subject: string; publicKey: string; privateKey: string }
  TTL: number
  timeout: number
  urgency: 'normal'
}

export type WebPushSend = (
  target: PushTarget,
  payload: string,
  options: WebPushOptions
) => Promise<unknown>

export function createWebPushSender(o: {
  publicKey: string
  privateKey: string
  subject: string
  send?: WebPushSend
}): PushSender {
  const send: WebPushSend = o.send ?? ((t, p, opts) => sendNotification(t, p, opts))
  const options: WebPushOptions = {
    vapidDetails: { subject: o.subject, publicKey: o.publicKey, privateKey: o.privateKey },
    TTL: PUSH_TTL_S,
    timeout: PUSH_TIMEOUT_MS,
    urgency: 'normal'
  }
  return {
    enabled: true,
    publicKey: o.publicKey,
    async send(target, payload): Promise<PushSendResult> {
      try {
        await send(target, payload, options)
        return 'sent'
      } catch (e) {
        const status = (e as { statusCode?: unknown } | null)?.statusCode
        return status === 404 || status === 410 ? 'gone' : 'failed'
      }
    }
  }
}
