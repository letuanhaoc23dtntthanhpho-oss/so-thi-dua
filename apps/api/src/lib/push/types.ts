export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } }

export type PushSendResult = 'sent' | 'gone' | 'failed'

export interface PushSender {
  readonly enabled: boolean
  readonly publicKey: string | null
  send(target: PushTarget, payload: string): Promise<PushSendResult>
}
