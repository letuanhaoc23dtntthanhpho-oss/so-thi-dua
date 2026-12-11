import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  disablePush,
  enablePush,
  pushEnvironment,
  unsubscribeLocal,
  urlBase64ToUint8Array
} from '../../src/lib/push'
import { server } from '../msw'

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'

function setUa(ua: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
}
function setStandalone(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) => ({ matches, media: q }) as MediaQueryList
  )
}
function installApis(sw: unknown) {
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })
  Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true })
  Object.defineProperty(window, 'Notification', {
    value: { permission: 'default', requestPermission: vi.fn() },
    configurable: true
  })
}
function removeApis() {
  delete (navigator as unknown as Record<string, unknown>).serviceWorker
  delete (window as unknown as Record<string, unknown>).PushManager
  delete (window as unknown as Record<string, unknown>).Notification
}

afterEach(() => {
  vi.restoreAllMocks()
  removeApis()
})

describe('urlBase64ToUint8Array', () => {
  it('giải mã base64url', () => {
    expect([...urlBase64ToUint8Array('AQID')]).toEqual([1, 2, 3])
    expect([...urlBase64ToUint8Array('BP-_')]).toEqual([4, 255, 191])
  })
})

describe('pushEnvironment', () => {
  beforeEach(() => setStandalone(false))
  it('thiếu serviceWorker => unsupported', () => {
    setUa(DESKTOP_UA)
    expect(pushEnvironment()).toBe('unsupported')
  })
  it('iPhone chưa cài vào Màn hình chính => ios-needs-install', () => {
    setUa(IPHONE_UA)
    installApis({})
    expect(pushEnvironment()).toBe('ios-needs-install')
  })
  it('iPhone đã standalone => supported', () => {
    setUa(IPHONE_UA)
    setStandalone(true)
    installApis({})
    expect(pushEnvironment()).toBe('supported')
  })
  it('máy tính đủ API => supported', () => {
    setUa(DESKTOP_UA)
    installApis({})
    expect(pushEnvironment()).toBe('supported')
  })
})

describe('enablePush / disablePush', () => {
  const unsubscribe = vi.fn().mockResolvedValue(true)
  const sub = {
    endpoint: 'https://push.example.test/e1',
    toJSON: () => ({
      endpoint: 'https://push.example.test/e1',
      keys: { p256dh: 'pk', auth: 'au' }
    }),
    unsubscribe
  }
  const subscribe = vi.fn()
  const register = vi.fn()
  let getSubscription: ReturnType<typeof vi.fn>

  beforeEach(() => {
    unsubscribe.mockClear()
    subscribe.mockReset().mockResolvedValue(sub)
    register.mockReset().mockResolvedValue({})
    getSubscription = vi.fn().mockResolvedValue(sub)
    const pushManager = { subscribe, getSubscription }
    installApis({
      register,
      ready: Promise.resolve({ pushManager }),
      getRegistration: vi.fn().mockResolvedValue({ pushManager })
    })
  })

  it('bị chặn quyền => denied, không gọi API', async () => {
    vi.mocked(Notification.requestPermission).mockResolvedValue('denied')
    let called = false
    server.use(
      http.post('*/api/v1/push/subscriptions', () => {
        called = true
        return new HttpResponse(null, { status: 204 })
      })
    )
    expect(await enablePush('AQID')).toBe('denied')
    expect(called).toBe(false)
    expect(register).not.toHaveBeenCalled()
  })

  it('được cấp quyền => đăng ký sw, subscribe, POST subscription', async () => {
    vi.mocked(Notification.requestPermission).mockResolvedValue('granted')
    let body: unknown = null
    server.use(
      http.post('*/api/v1/push/subscriptions', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 204 })
      })
    )
    expect(await enablePush('AQID')).toBe('on')
    expect(register).toHaveBeenCalledWith('/sw.js')
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([1, 2, 3])
    })
    expect(body).toEqual({
      endpoint: 'https://push.example.test/e1',
      keys: { p256dh: 'pk', auth: 'au' }
    })
  })

  it('disablePush gửi DELETE rồi unsubscribe; lỗi 500 vẫn resolve', async () => {
    let body: unknown = null
    server.use(
      http.delete('*/api/v1/push/subscriptions', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 204 })
      })
    )
    await disablePush()
    expect(body).toEqual({ endpoint: 'https://push.example.test/e1' })
    expect(unsubscribe).toHaveBeenCalledTimes(1)

    server.use(
      http.delete('*/api/v1/push/subscriptions', () =>
        HttpResponse.json({ error: { code: 'x', message: 'lỗi' } }, { status: 500 })
      )
    )
    await expect(disablePush()).resolves.toBeUndefined()
  })

  it('unsubscribeLocal chỉ hủy cục bộ, không gọi máy chủ, không ném lỗi', async () => {
    let called = false
    server.use(
      http.delete('*/api/v1/push/subscriptions', () => {
        called = true
        return new HttpResponse(null, { status: 204 })
      })
    )
    await unsubscribeLocal()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(called).toBe(false)
    unsubscribe.mockRejectedValueOnce(new Error('x'))
    await expect(unsubscribeLocal()).resolves.toBeUndefined()
  })
})
