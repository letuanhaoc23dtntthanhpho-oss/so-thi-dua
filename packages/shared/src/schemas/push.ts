import { z } from 'zod'

const b64url = /^[A-Za-z0-9_-]+$/

/** Máy chủ đẩy tin của trình duyệt (chống SSRF: server sẽ POST tới endpoint này). */
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com'
]
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com']

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let u: URL
  try {
    u = new URL(endpoint)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.port !== '' || u.username !== '' || u.password !== '') {
    return false
  }
  const host = u.hostname.toLowerCase()
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s))
}

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .refine(isAllowedPushEndpoint, 'Máy chủ thông báo không được hỗ trợ'),
  keys: z.object({
    p256dh: z.string().min(1).max(200).regex(b64url),
    auth: z.string().min(1).max(100).regex(b64url)
  })
})

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().min(1).max(2048)
})

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeSchema>
export type VapidKeyDto = { publicKey: string | null }
