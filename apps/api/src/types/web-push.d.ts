declare module 'web-push' {
  export function sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload?: string,
    options?: {
      vapidDetails?: { subject: string; publicKey: string; privateKey: string }
      TTL?: number
      timeout?: number
      urgency?: 'very-low' | 'low' | 'normal' | 'high'
    }
  ): Promise<{ statusCode: number; body: string; headers: Record<string, string> }>

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }

  export class WebPushError extends Error {
    statusCode: number
    body: string
  }
}
