import { z } from 'zod'

const b64url = /^[A-Za-z0-9_-]+$/

export const pushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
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
