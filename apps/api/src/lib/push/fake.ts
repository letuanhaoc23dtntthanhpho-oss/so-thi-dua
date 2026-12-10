import type { PushMessage } from '@sotd/shared'
import type { PushSender, PushSendResult, PushTarget } from './types'

export class FakePush implements PushSender {
  readonly enabled: boolean
  readonly publicKey: string | null
  sent: { endpoint: string; message: PushMessage }[] = []
  gone = new Set<string>()
  failing = new Set<string>()
  throwing = new Set<string>()

  constructor(o: { enabled?: boolean } = {}) {
    this.enabled = o.enabled ?? true
    this.publicKey = this.enabled ? 'test-vapid-public-key' : null
  }

  async send(target: PushTarget, payload: string): Promise<PushSendResult> {
    if (this.throwing.has(target.endpoint)) throw new Error('push down')
    if (this.gone.has(target.endpoint)) return 'gone'
    if (this.failing.has(target.endpoint)) return 'failed'
    this.sent.push({ endpoint: target.endpoint, message: JSON.parse(payload) as PushMessage })
    return 'sent'
  }
}
