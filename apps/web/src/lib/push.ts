import type { PushSubscriptionInput } from '@sotd/shared'
import { apiFetch } from '../api/client'

export type PushEnv = 'supported' | 'unsupported' | 'ios-needs-install'

export function urlBase64ToUint8Array(s: string): Uint8Array<ArrayBuffer> {
  const padded = s + '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function isIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function pushEnvironment(): PushEnv {
  if (isIos() && !isStandalone()) return 'ios-needs-install'
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return 'unsupported'
  }
  return 'supported'
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg ? reg.pushManager.getSubscription() : null
}

function toInput(sub: PushSubscription): PushSubscriptionInput {
  const json = sub.toJSON()
  return {
    endpoint: sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' }
  }
}

async function postSubscription(sub: PushSubscription): Promise<void> {
  await apiFetch<void>('/push/subscriptions', { method: 'POST', body: toInput(sub) })
}

export async function enablePush(publicKey: string): Promise<'on' | 'denied'> {
  if ((await Notification.requestPermission()) !== 'granted') return 'denied'
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey)
  })
  await postSubscription(sub)
  return 'on'
}

export async function disablePush(): Promise<void> {
  try {
    const sub = await currentSubscription()
    if (!sub) return
    try {
      await apiFetch<void>('/push/subscriptions', {
        method: 'DELETE',
        body: { endpoint: sub.endpoint }
      })
    } finally {
      await sub.unsubscribe()
    }
  } catch {
    // Không để lỗi thông báo cản đăng xuất / tắt thông báo.
  }
}

/** Đăng ký lại subscription hiện có cho người đang đăng nhập (máy dùng chung). */
export async function syncPushSubscription(): Promise<void> {
  try {
    if (pushEnvironment() !== 'supported' || Notification.permission !== 'granted') return
    const sub = await currentSubscription()
    if (sub) await postSubscription(sub)
  } catch {
    // Bỏ qua.
  }
}

/** Chỉ hủy subscription của trình duyệt này (phiên đã mất nên không gọi máy chủ). Không bao giờ ném lỗi. */
export async function unsubscribeLocal(): Promise<void> {
  try {
    const sub = await currentSubscription()
    if (sub) await sub.unsubscribe()
  } catch {
    // Bỏ qua.
  }
}
