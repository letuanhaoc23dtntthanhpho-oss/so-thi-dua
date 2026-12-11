import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown) => void
type Handlers = Record<string, Handler>
const code = readFileSync(resolve(import.meta.dirname, '../../public/sw.js'), 'utf8')

let handlers: Handlers
let fakeSelf: {
  addEventListener: (t: string, fn: Handler) => void
  registration: { showNotification: ReturnType<typeof vi.fn> }
  clients: { matchAll: ReturnType<typeof vi.fn>; openWindow: ReturnType<typeof vi.fn> }
  location: { origin: string }
}

beforeEach(() => {
  handlers = {}
  fakeSelf = {
    addEventListener: (t, fn) => {
      handlers[t] = fn
    },
    registration: { showNotification: vi.fn().mockResolvedValue(undefined) },
    clients: { matchAll: vi.fn(), openWindow: vi.fn().mockResolvedValue(null) },
    location: { origin: 'https://app.test' }
  }
  new Function('self', code)(fakeSelf)
})

function pushEvent(data: unknown) {
  const waits: Promise<unknown>[] = []
  handlers['push']!({
    data: data === null ? null : { json: () => data },
    waitUntil: (p: Promise<unknown>) => waits.push(p)
  })
  return Promise.all(waits)
}

function clickEvent(url?: string) {
  const waits: Promise<unknown>[] = []
  const close = vi.fn()
  handlers['notificationclick']!({
    notification: { close, data: url ? { url } : undefined },
    waitUntil: (p: Promise<unknown>) => waits.push(p)
  })
  return { close, done: Promise.all(waits) }
}

describe('service worker', () => {
  it('push hiện thông báo', async () => {
    await pushEvent({
      title: 'Đề nghị xem lại mới',
      body: 'Lớp trưởng · 10A1: Vệ sinh — P101',
      url: '/ne-nep/xem-lai?id=a1',
      tag: 'appeal-a1'
    })
    expect(fakeSelf.registration.showNotification).toHaveBeenCalledWith('Đề nghị xem lại mới', {
      body: 'Lớp trưởng · 10A1: Vệ sinh — P101',
      tag: 'appeal-a1',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: '/ne-nep/xem-lai?id=a1' }
    })
  })

  it('push không có dữ liệu dùng mặc định', async () => {
    await pushEvent(null)
    const [title, opts] = fakeSelf.registration.showNotification.mock.calls[0] ?? []
    expect(title).toBe('Quảng Ninh Edu')
    expect(opts?.data).toEqual({ url: '/' })
  })

  it('bấm thông báo: focus + navigate client có sẵn', async () => {
    const client = {
      url: 'https://app.test/cham-diem',
      focus: vi.fn().mockResolvedValue(undefined),
      navigate: vi.fn().mockResolvedValue(undefined)
    }
    fakeSelf.clients.matchAll.mockResolvedValue([client])
    const { close, done } = clickEvent('/ne-nep/xem-lai?id=a1')
    await done
    expect(close).toHaveBeenCalled()
    expect(client.focus).toHaveBeenCalled()
    expect(client.navigate).toHaveBeenCalledWith('/ne-nep/xem-lai?id=a1')
    expect(fakeSelf.clients.openWindow).not.toHaveBeenCalled()
  })

  it('bấm thông báo: navigate lỗi => openWindow', async () => {
    const client = {
      url: 'https://app.test/x',
      focus: vi.fn().mockResolvedValue(undefined),
      navigate: vi.fn().mockRejectedValue(new Error('x'))
    }
    fakeSelf.clients.matchAll.mockResolvedValue([client])
    await clickEvent('/a').done
    expect(fakeSelf.clients.openWindow).toHaveBeenCalledWith('/a')
  })

  it('activate gọi clients.claim', async () => {
    const claim = vi.fn().mockResolvedValue(undefined)
    ;(fakeSelf.clients as unknown as { claim: unknown }).claim = claim
    const waits: Promise<unknown>[] = []
    handlers['activate']!({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect(claim).toHaveBeenCalled()
  })

  it('bấm thông báo: không có client => openWindow', async () => {
    fakeSelf.clients.matchAll.mockResolvedValue([])
    await clickEvent('/ne-nep/xem-lai?id=a1').done
    expect(fakeSelf.clients.openWindow).toHaveBeenCalledWith('/ne-nep/xem-lai?id=a1')
  })
})
