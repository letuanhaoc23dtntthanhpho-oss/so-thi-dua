import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAnnouncement, createClass } from '../helpers/factories'
import { buildMultipart } from '../helpers/multipart'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage'
import { purgeOldAnnouncements } from '../../src/jobs/announcement-retention'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let storage: InMemoryStorage

beforeAll(async () => {
  ;({ app, prisma, clock, storage } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  await storage.deleteMany(storage.keys())
})

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0, 0, 0, 0, 0])
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])

async function setup() {
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const gv = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2')
  const an = await createActor(app, prisma, { classId: A.id })
  const chi = await createActor(app, prisma, { classId: B.id })
  const ann = await createAnnouncement(prisma, {
    classId: A.id,
    authorId: gv.user.id,
    authorName: 'GV'
  })
  return { ad, gv, A, B, an, chi, ann }
}

async function upload(cookie: string, id: string, name: string, content: Buffer) {
  const mp = buildMultipart('file', name, content)
  return await app.inject({
    method: 'POST',
    url: `/api/v1/announcements/${id}/attachments`,
    headers: { ...mp.headers, cookie, 'x-app': 'sotd' },
    payload: mp.payload
  })
}

describe('POST /announcements/:id/attachments', () => {
  it('nhận file đúng chữ ký; DTO có url ký và tên gốc UTF-8', async () => {
    const s = await setup()
    const res = await upload(s.gv.cookie, s.ann.id, 'Kế hoạch tuần.pdf', PDF)
    expect(res.statusCode).toBe(201)
    const [f] = res.json().attachments
    expect(f).toMatchObject({
      fileName: 'Kế hoạch tuần.pdf',
      mimeType: 'application/pdf',
      size: PDF.length
    })
    expect(f.previewUrl).toMatch(/^\/api\/v1\/files\/announcements\//)
    expect(f.url).toContain('&name=')
    expect(storage.keys()).toHaveLength(1)

    for (const [name, buf] of [
      ['a.docx', ZIP],
      ['a.xlsx', ZIP],
      ['a.pptx', ZIP],
      ['a.doc', OLE],
      ['a.png', PNG]
    ] as const) {
      const extra = await createAnnouncement(prisma, { classId: s.A.id })
      expect((await upload(s.ad.cookie, extra.id, name, buf)).statusCode, name).toBe(201)
    }
  })

  it('sai chữ ký / đuôi không cho phép ⇒ 400 file_type_not_allowed', async () => {
    const s = await setup()
    for (const [name, buf] of [
      ['fake.pdf', PNG],
      ['x.docx', OLE],
      ['x.doc', ZIP],
      ['run.exe', Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00')],
      ['a.zip', ZIP],
      ['noext', PDF]
    ] as const) {
      const res = await upload(s.gv.cookie, s.ann.id, name, buf)
      expect(res.statusCode, name).toBe(400)
      expect(res.json().error.code).toBe('file_type_not_allowed')
    }
    expect(storage.keys()).toHaveLength(0)
  })

  it('quá 10 MB ⇒ 413 file_too_large', async () => {
    const s = await setup()
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)] as unknown as Uint8Array[])
    const res = await upload(s.gv.cookie, s.ann.id, 'big.pdf', big)
    expect(res.statusCode).toBe(413)
    expect(res.json().error.code).toBe('file_too_large')
    expect(storage.keys()).toHaveLength(0)
  })

  it('file thứ 6 ⇒ 400 too_many_files', async () => {
    const s = await setup()
    for (let i = 0; i < 5; i++) {
      expect((await upload(s.gv.cookie, s.ann.id, `f${i}.pdf`, PDF)).statusCode).toBe(201)
    }
    const res = await upload(s.gv.cookie, s.ann.id, 'f6.pdf', PDF)
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('too_many_files')
  })

  it('không phải tác giả/Quản lý ⇒ 403; HS ⇒ 403; không multipart ⇒ 400', async () => {
    const s = await setup()
    const other = await createActor(app, prisma, { role: 'TEACHER' })
    expect((await upload(other.cookie, s.ann.id, 'a.pdf', PDF)).statusCode).toBe(403)
    expect((await upload(s.an.cookie, s.ann.id, 'a.pdf', PDF)).statusCode).toBe(403)
    const res = await s.gv.api.post(`/announcements/${s.ann.id}/attachments`, {})
    expect(res.statusCode).toBe(400)
  })
})

describe('xem / tải và xóa', () => {
  it('chỉ người xem được thông báo thấy url; lấy file qua Signed URL', async () => {
    const s = await setup()
    await upload(s.gv.cookie, s.ann.id, 'Đề.pdf', PDF)
    const mine = (await s.an.api.get('/announcements')).json().items[0]
    expect(mine.attachments).toHaveLength(1)
    const file = await app.inject({ method: 'GET', url: mine.attachments[0].url })
    expect(file.statusCode).toBe(200)
    expect(file.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Đề.pdf')}`
    )
    expect(file.rawPayload.equals(PDF)).toBe(true)
    const prev = await app.inject({ method: 'GET', url: mine.attachments[0].previewUrl })
    expect(prev.headers['content-disposition']).toBeUndefined()

    // HS lớp khác không thấy thông báo ⇒ không có URL; URL không ký ⇒ 403.
    expect((await s.chi.api.get('/announcements')).json().items).toHaveLength(0)
    const unsigned = mine.attachments[0].url.split('?')[0]
    expect((await app.inject({ method: 'GET', url: unsigned })).statusCode).toBe(403)
  })

  it('xóa một tệp và xóa thông báo xóa file trong storage', async () => {
    const s = await setup()
    const r1 = await upload(s.gv.cookie, s.ann.id, 'a.pdf', PDF)
    await upload(s.gv.cookie, s.ann.id, 'b.png', PNG)
    expect(storage.keys()).toHaveLength(2)
    const attId = r1.json().attachments[0].id
    const del = await s.gv.api.delete(`/announcements/${s.ann.id}/attachments/${attId}`)
    expect(del.statusCode).toBe(200)
    expect(del.json().attachments).toHaveLength(1)
    expect(storage.keys()).toHaveLength(1)
    expect(
      (await s.gv.api.delete(`/announcements/${s.ann.id}/attachments/${attId}`)).statusCode
    ).toBe(404)

    expect((await s.gv.api.delete(`/announcements/${s.ann.id}`)).statusCode).toBe(204)
    expect(storage.keys()).toHaveLength(0)
    expect(await prisma.announcementAttachment.count()).toBe(0)
  })

  it('job tự xóa sau 3 tháng xóa cả file', async () => {
    const s = await setup()
    await upload(s.gv.cookie, s.ann.id, 'a.pdf', PDF)
    await prisma.announcement.update({
      where: { id: s.ann.id },
      data: { createdAt: new Date('2026-01-01T00:00:00Z') }
    })
    expect(await purgeOldAnnouncements(prisma, clock.now(), storage)).toBe(1)
    expect(storage.keys()).toHaveLength(0)
    expect(await prisma.announcementAttachment.count()).toBe(0)
  })
})
