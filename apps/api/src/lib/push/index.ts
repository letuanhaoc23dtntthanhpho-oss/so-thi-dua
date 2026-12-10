import type { Env } from '../../config/env'
import type { PushSender } from './types'
import { createWebPushSender } from './web-push'

export type { PushSender, PushSendResult, PushTarget } from './types'
export { FakePush } from './fake'
export { createWebPushSender } from './web-push'

export const disabledPushSender: PushSender = {
  enabled: false,
  publicKey: null,
  async send() {
    return 'failed'
  }
}

export function createPushSender(env: Env): PushSender {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT) {
    return createWebPushSender({
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
      subject: env.VAPID_SUBJECT
    })
  }
  return disabledPushSender
}
