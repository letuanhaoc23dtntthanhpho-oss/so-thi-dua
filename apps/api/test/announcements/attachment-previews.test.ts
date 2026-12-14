import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAnnouncement, createClass } from '../helpers/factories'
import { buildMultipart } from '../helpers/multipart'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage'
import {
  ConversionRejectedError,
  ConverterUnavailableError,
  type OfficeConverter
} from '../../src/lib/office-converter'
import { createAttachmentPreviews } from '../../src/modules/announcements/attachment-previews'
import { purgeOldAnnouncements } from '../../src/jobs/announcement-retention'

const PDF = new TextEncoder().encode('%PDF-1.4\nfake')
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0, 0, 0, 0, 0])
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }

type Call = { ext: string; data: Uint8Array; signal?: AbortSignal }
class ControlledConverter implements OfficeConverter {
  calls: Call[] = []
  /** Quyết định cho từng lần gọi; mặc định trả PDF. */
  handler: (c: Call, n: number) => Promise<Uint8Array> = async () => PDF
  async toPdf(c: Call): Promise<Uint8Array> {
    this.calls.push(c)
    return this.handler(c, this.calls.length)
  }
}
const gate = () => {
  let open!: () => void
  const p = new Promise<void>((r) => (open = r))
  return { p, open }
}
const waitFor = async (fn: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 400; i++) {
    if (await fn()) return
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('waitFor quá giờ')
}

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let storage: InMemoryStorage
const converter = new ControlledConverter()

beforeAll(async () => {
  ;({ app, prisma, clock, storage } = await createTestApp({ officeConverter: converter }))
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  await storage.deleteMany(storage.keys())
  converter.calls = []
  converter.handler = async () => PDF
  storage.afterPut = undefined
  storage.failPutAt = undefined
})

let seq = 0
async function addOffice(announcementId: string, ext = 'docx', over: Record<string, unknown> = {}) {
  const key = `announcements/${announcementId}/src-${++seq}.${ext}`
  await storage.put(key, Buffer.concat([ZIP, Buffer.from(`#${seq}`)]), 'application/octet-stream')
  return prisma.announcementAttachment.create({
    data: {
      announcementId,
      fileName: `Tệp bí mật ${seq}.${ext}`,
      mimeType: 'application/octet-stream',
      size: ZIP.length,
      storageKey: key,
      previewState: 'PENDING',
      createdAt: new Date(Date.UTC(2026, 11, 9, 2, 0, seq)),
      ...over
    }
  })
}
const row = (id: string) => prisma.announcementAttachment.findUniqueOrThrow({ where: { id } })
const pdfKeys = () => storage.keys().filter((k) => k.endsWith('.pdf'))
const mk = (conv: OfficeConverter | null = converter) =>
  createAttachmentPreviews({ prisma, storage, converter: conv, logger })

describe('createAttachmentPreviews: chuyển đổi', () => {
  it('thành công: READY + previewKey dưới announcements/<id>/, đếm lần TRƯỚC khi gửi', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    let attemptsWhileSending = -1
    converter.handler = async () => {
      attemptsWhileSending = (await row(a.id)).previewAttempts
      return PDF
    }
    await mk().drain()
    const r = await row(a.id)
    expect(attemptsWhileSending).toBe(1)
    expect(r.previewState).toBe('READY')
    expect(r.previewKey).toMatch(new RegExp(`^announcements/${ann.id}/[0-9a-f-]{36}\\.pdf$`))
    expect(storage.keys()).toContain(r.previewKey)
    expect(converter.calls[0]!.ext).toBe('docx')
  })

  it('log không chứa tên tệp', async () => {
    const ann = await createAnnouncement(prisma)
    await addOffice(ann.id)
    converter.handler = async () => {
      throw new Error('hỏng')
    }
    logger.warn.mockClear()
    await mk().drain()
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('Tệp bí mật')
  })

  it('ConversionRejectedError ⇒ FAILED, không thử lại', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    converter.handler = async () => {
      throw new ConversionRejectedError()
    }
    await mk().drain()
    expect((await row(a.id)).previewState).toBe('FAILED')
    expect(converter.calls).toHaveLength(1)
  })

  it('ConverterUnavailableError ⇒ trả lại lần đếm, giữ PENDING, dừng cả lượt', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    const b = await addOffice(ann.id)
    converter.handler = async () => {
      throw new ConverterUnavailableError()
    }
    await mk().drain()
    expect(converter.calls).toHaveLength(1)
    for (const x of [a, b]) {
      const r = await row(x.id)
      expect(r.previewState).toBe('PENDING')
      expect(r.previewAttempts).toBe(0)
    }
  })

  it('tệp luôn lỗi: mỗi lượt thử một lần, dừng sau đúng 3 lần, không chặn tệp sau', async () => {
    const ann = await createAnnouncement(prisma)
    const bad = await addOffice(ann.id)
    const good = await addOffice(ann.id)
    converter.handler = async (_c, n) => {
      if (n !== 2) throw new Error('503')
      return PDF
    }
    const p = mk()
    await p.drain()
    // Lượt đầu: tệp lỗi chỉ chiếm một lần gửi, tệp sau đã xong.
    expect((await row(bad.id)).previewState).toBe('PENDING')
    expect((await row(good.id)).previewState).toBe('READY')
    await p.drain()
    await p.drain()
    await p.drain()
    const r = await row(bad.id)
    expect(r.previewState).toBe('FAILED')
    expect(r.previewAttempts).toBe(3)
    expect((await row(good.id)).previewState).toBe('READY')
    expect(converter.calls).toHaveLength(4)
  })

  it('lỗi một lần rồi thành công ⇒ READY ở lượt sau', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    converter.handler = async (_c, n) => {
      if (n === 1) throw new Error('đứt kết nối')
      return PDF
    }
    const p = mk()
    await p.drain()
    expect((await row(a.id)).previewState).toBe('PENDING')
    await p.drain()
    const r = await row(a.id)
    expect(r.previewState).toBe('READY')
    expect(r.previewAttempts).toBe(2)
  })

  it('tệp đã đủ 3 lần từ trước (sập giữa chừng) ⇒ FAILED, không gửi nữa', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id, 'docx', { previewAttempts: 3 })
    await mk().drain()
    expect((await row(a.id)).previewState).toBe('FAILED')
    expect(converter.calls).toHaveLength(0)
  })

  it('tệp gốc mất trong kho ⇒ FAILED; lỗi kho một tệp không chặn tệp sau', async () => {
    const ann = await createAnnouncement(prisma)
    const lost = await addOffice(ann.id)
    await storage.delete(lost.storageKey)
    const x = await addOffice(ann.id)
    const y = await addOffice(ann.id)
    let failed = false
    storage.afterPut = async (key) => {
      if (failed || !key.endsWith('.pdf')) return
      failed = true // PDF đầu tiên (của x) lỗi kho, lượt sau thử lại thành công
      await storage.delete(key)
      throw new Error('storage down')
    }
    const p = mk()
    await p.drain()
    expect((await row(lost.id)).previewState).toBe('FAILED')
    expect((await row(x.id)).previewState).toBe('PENDING')
    expect((await row(y.id)).previewState).toBe('READY')
    await p.drain()
    expect((await row(x.id)).previewState).toBe('READY')
    expect((await row(y.id)).previewState).toBe('READY')
  })

  it('thứ tự: ít lần thử trước, rồi cũ trước', async () => {
    const ann = await createAnnouncement(prisma)
    const retried = await addOffice(ann.id, 'docx', { previewAttempts: 1 })
    const older = await addOffice(ann.id)
    const newer = await addOffice(ann.id)
    const order: string[] = []
    converter.handler = async (c) => {
      order.push(Buffer.from(c.data).toString('latin1').slice(ZIP.length))
      return PDF
    }
    await mk().drain()
    expect(order).toEqual([
      Buffer.from(`#${older.storageKey.match(/src-(\d+)/)![1]}`).toString(),
      Buffer.from(`#${newer.storageKey.match(/src-(\d+)/)![1]}`).toString(),
      Buffer.from(`#${retried.storageKey.match(/src-(\d+)/)![1]}`).toString()
    ])
    expect(converter.calls).toHaveLength(3)
  })

  it('không có converter: enabled=false, kick/drain không làm gì', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    const p = mk(null)
    expect(p.enabled).toBe(false)
    p.kick()
    await p.drain()
    expect((await row(a.id)).previewState).toBe('PENDING')
  })

  it('kick khi đang chạy ⇒ chạy thêm một vòng cho tệp mới', async () => {
    const ann = await createAnnouncement(prisma)
    const first = await addOffice(ann.id)
    const g = gate()
    let n = 0
    converter.handler = async () => {
      if (++n === 1) await g.p
      return PDF
    }
    const p = mk()
    p.kick()
    await waitFor(() => converter.calls.length === 1)
    const late = await addOffice(ann.id)
    p.kick()
    p.kick()
    g.open()
    await p.drain()
    expect((await row(first.id)).previewState).toBe('READY')
    expect((await row(late.id)).previewState).toBe('READY')
  })
})

describe('createAttachmentPreviews: dừng và khởi động lại', () => {
  it('stop() giữa chừng: giữ PENDING, trả lại lần đếm; bộ mới làm tiếp, không bị tính lần', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    const b = await addOffice(ann.id)
    converter.handler = (c) =>
      new Promise((_res, rej) => {
        c.signal!.addEventListener('abort', () => rej(new Error('aborted')))
      })
    const p1 = mk()
    p1.kick()
    await waitFor(() => converter.calls.length === 1)
    expect((await row(a.id)).previewAttempts).toBe(1)
    await p1.stop()
    for (const x of [a, b]) {
      const r = await row(x.id)
      expect(r.previewState).toBe('PENDING')
      expect(r.previewAttempts).toBe(0)
    }
    // sau stop không chạy nữa
    p1.kick()
    await p1.drain()
    expect(converter.calls).toHaveLength(1)

    converter.handler = async () => PDF
    const p2 = mk()
    await p2.drain()
    for (const x of [a, b]) {
      const r = await row(x.id)
      expect(r.previewState).toBe('READY')
      expect(r.previewAttempts).toBe(1)
    }
  })

  it('tắt converter rồi bật lại: PENDING được làm tiếp và không bị tính lần', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    converter.handler = async () => {
      throw new ConverterUnavailableError()
    }
    for (let i = 0; i < 5; i++) await mk().drain()
    expect(await row(a.id)).toMatchObject({ previewState: 'PENDING', previewAttempts: 0 })
    converter.handler = async () => PDF
    await mk().drain()
    expect(await row(a.id)).toMatchObject({ previewState: 'READY', previewAttempts: 1 })
  })
})

describe('không để lại PDF mồ côi', () => {
  async function adminCookie() {
    return (await createActor(app, prisma, { role: 'ADMIN' })).cookie
  }
  const del = (cookie: string, url: string) =>
    app.inject({ method: 'DELETE', url, headers: { cookie, 'x-app': 'sotd' } })

  it('xóa tệp khi đang chuyển', async () => {
    const cookie = await adminCookie()
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    const g = gate()
    converter.handler = async () => {
      await g.p
      return PDF
    }
    const p = mk()
    p.kick()
    await waitFor(() => converter.calls.length === 1)
    expect(
      (await del(cookie, `/api/v1/announcements/${ann.id}/attachments/${a.id}`)).statusCode
    ).toBe(200)
    g.open()
    await p.drain()
    expect(pdfKeys()).toEqual([])
    expect(storage.keys()).toEqual([])
  })

  it('xóa thông báo khi đang chuyển', async () => {
    const cookie = await adminCookie()
    const ann = await createAnnouncement(prisma)
    await addOffice(ann.id)
    const g = gate()
    converter.handler = async () => {
      await g.p
      return PDF
    }
    const p = mk()
    p.kick()
    await waitFor(() => converter.calls.length === 1)
    expect((await del(cookie, `/api/v1/announcements/${ann.id}`)).statusCode).toBe(204)
    g.open()
    await p.drain()
    expect(storage.keys()).toEqual([])
  })

  it('xóa đúng lúc giữa put PDF và ghi READY (count 0 ⇒ xóa PDF vừa ghi)', async () => {
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    storage.afterPut = async (key) => {
      if (key.endsWith('.pdf')) await prisma.announcementAttachment.delete({ where: { id: a.id } })
    }
    await mk().drain()
    expect(pdfKeys()).toEqual([])
  })

  it('xóa tệp/thông báo đã READY ⇒ xóa cả tệp gốc và PDF', async () => {
    const cookie = await adminCookie()
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    const b = await addOffice(ann.id)
    await mk().drain()
    expect(pdfKeys()).toHaveLength(2)
    expect(
      (await del(cookie, `/api/v1/announcements/${ann.id}/attachments/${a.id}`)).statusCode
    ).toBe(200)
    expect(pdfKeys()).toHaveLength(1)
    expect(storage.keys()).toHaveLength(2)
    expect((await del(cookie, `/api/v1/announcements/${ann.id}`)).statusCode).toBe(204)
    expect(storage.keys()).toEqual([])
    expect(await prisma.announcementAttachment.count({ where: { id: b.id } })).toBe(0)
  })

  it('xóa đúng lúc READY vừa ghi sau khi handler đã đọc dữ liệu cũ', async () => {
    let goneByDelete = false
    // Handler xóa dùng RETURNING của chính câu lệnh xóa nên thấy previewKey mới nhất.
    const cookie = await adminCookie()
    const ann = await createAnnouncement(prisma)
    const a = await addOffice(ann.id)
    storage.afterPut = async (key) => {
      if (!key.endsWith('.pdf')) return
      // Đặt READY ngay tại đây rồi xóa: câu lệnh xóa phải trả đúng previewKey.
      await prisma.announcementAttachment.update({
        where: { id: a.id },
        data: { previewState: 'READY', previewKey: key }
      })
      await del(cookie, `/api/v1/announcements/${ann.id}/attachments/${a.id}`)
      // Kiểm ngay tại đây: PDF do chính lệnh xóa dọn, không phải do bước dọn của lượt chuyển sau đó.
      goneByDelete = !storage.keys().includes(key)
    }
    await mk().drain()
    expect(goneByDelete).toBe(true)
    expect(storage.keys()).toEqual([])
  })

  it('job dọn 3 tháng xóa cả PDF', async () => {
    const ann = await createAnnouncement(prisma, { createdAt: new Date('2026-01-01T00:00:00Z') })
    await addOffice(ann.id)
    await mk().drain()
    expect(pdfKeys()).toHaveLength(1)
    expect(await purgeOldAnnouncements(prisma, new Date('2026-12-09T00:00:00Z'), storage)).toBe(1)
    expect(storage.keys()).toEqual([])
  })
})

describe('tuyến announcements với converter', () => {
  const upload = (cookie: string, id: string, name: string, content: Buffer) => {
    const mp = buildMultipart('file', name, content)
    return app.inject({
      method: 'POST',
      url: `/api/v1/announcements/${id}/attachments`,
      headers: { ...mp.headers, cookie, 'x-app': 'sotd' },
      payload: mp.payload
    })
  }

  it('tải lên trả về ngay, không chờ chuyển; sau đó READY có previewUrl ký, không có tên', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const ann = await createAnnouncement(prisma)
    const g = gate()
    converter.handler = async () => {
      await g.p
      return PDF
    }
    const res = await upload(ad.cookie, ann.id, 'Kế hoạch.docx', ZIP)
    expect(res.statusCode).toBe(201)
    const [f] = res.json().attachments
    expect(f).toMatchObject({
      fileName: 'Kế hoạch.docx',
      previewStatus: 'pending',
      previewUrl: null
    })
    await waitFor(() => converter.calls.length === 1)
    g.open()
    await app.attachmentPreviews.drain()
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/announcements',
      headers: { cookie: ad.cookie }
    })
    const [g2] = list.json().items[0].attachments
    expect(g2.previewStatus).toBe('ready')
    expect(g2.previewUrl).toMatch(/^\/api\/v1\/files\/announcements\/.+\.pdf\?/)
    expect(g2.previewUrl).not.toContain('name=')
    expect(g2.url).toContain('&name=')
  })

  it('FAILED ⇒ failed; ảnh/PDF ⇒ ready; Office khác chưa chuyển ⇒ none khi NONE', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const ann = await createAnnouncement(prisma)
    converter.handler = async () => {
      throw new ConversionRejectedError()
    }
    await upload(ad.cookie, ann.id, 'a.xlsx', ZIP)
    await app.attachmentPreviews.drain()
    const pdf = await upload(ad.cookie, ann.id, 'b.pdf', Buffer.from('%PDF-1.4\n1 0 obj\n'))
    const atts = pdf.json().attachments as Array<{ fileName: string; previewStatus: string }>
    expect(atts.find((x) => x.fileName === 'a.xlsx')!.previewStatus).toBe('failed')
    expect(atts.find((x) => x.fileName === 'b.pdf')!.previewStatus).toBe('ready')
  })

  it('HS lớp khác không thấy thông báo nên không có link bản xem', async () => {
    const A = await createClass(prisma, '10A1')
    const B = await createClass(prisma, '10A2')
    const ann = await createAnnouncement(prisma, { classId: A.id })
    await addOffice(ann.id)
    await mk().drain()
    const own = await createActor(app, prisma, { classId: A.id })
    const other = await createActor(app, prisma, { classId: B.id })
    const get = (cookie: string) =>
      app.inject({ method: 'GET', url: '/api/v1/announcements', headers: { cookie } })
    expect((await get(own.cookie)).json().items[0].attachments[0].previewUrl).toMatch(/\.pdf\?/)
    const o = await get(other.cookie)
    expect(o.json().items).toHaveLength(0)
    expect(o.body).not.toContain('.pdf')

    // Lấy theo id: đúng lớp thấy tệp, lớp khác 404, id lạ 404, chưa đăng nhập 401.
    const one = (cookie?: string, id = ann.id) =>
      app.inject({
        method: 'GET',
        url: `/api/v1/announcements/${id}`,
        headers: cookie ? { cookie } : {}
      })
    const mine = await one(own.cookie)
    expect(mine.statusCode).toBe(200)
    expect(mine.json()).toMatchObject({ id: ann.id, attachments: [{ previewStatus: 'ready' }] })
    const hidden = await one(other.cookie)
    expect(hidden.statusCode).toBe(404)
    expect(hidden.body).not.toContain('.pdf')
    expect((await one(own.cookie, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(404)
    expect((await one()).statusCode).toBe(401)
  })
})

describe('tuyến announcements khi không có converter', () => {
  it('Office ⇒ vẫn PENDING trong DB nhưng DTO là none; không gọi converter', async () => {
    const t = await createTestApp()
    try {
      const ad = await createActor(t.app, t.prisma, { role: 'ADMIN' })
      const ann = await createAnnouncement(t.prisma)
      const mp = buildMultipart('file', 'a.docx', ZIP)
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/v1/announcements/${ann.id}/attachments`,
        headers: { ...mp.headers, cookie: ad.cookie, 'x-app': 'sotd' },
        payload: mp.payload
      })
      expect(res.statusCode).toBe(201)
      expect(res.json().attachments[0]).toMatchObject({ previewStatus: 'none', previewUrl: null })
      const db = await t.prisma.announcementAttachment.findFirstOrThrow()
      expect(db.previewState).toBe('PENDING')
      expect(t.app.attachmentPreviews.enabled).toBe(false)
    } finally {
      await t.app.close()
    }
  })
})
