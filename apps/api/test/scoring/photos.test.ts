import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createAppeal, createEvaluation, makeTarget } from '../helpers/factories'
import { jpegBase64 } from '../helpers/images'
import type { PrismaClient } from '../../src/lib/prisma'
import { fixedClock } from '../../src/lib/clock'
import { InMemoryStorage } from '../../src/lib/storage'
import {
  deleteUnreferencedPhotos,
  evaluationPhotoKey,
  photoKey,
  savePhotos
} from '../../src/modules/scoring/photos'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage

beforeAll(async () => {
  ;({ app, prisma, storage } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  storage.failPutAt = undefined
  await storage.deleteMany(storage.keys())
})

const NOW = new Date('2026-11-30T17:30:00Z') // đã sang tháng 12 giờ VN

describe('evaluationPhotoKey', () => {
  it('năm/tháng theo giờ VN', () => {
    expect(evaluationPhotoKey(NOW, 'u')).toBe('evaluations/2026/12/u.jpg')
  })
})

describe('savePhotos', () => {
  it('ghi đủ ảnh và trả khóa', async () => {
    const keys = await savePhotos(storage, [jpegBase64(), jpegBase64()], NOW)
    expect(keys).toHaveLength(2)
    for (const k of keys) expect(k).toMatch(/^evaluations\/2026\/12\/[0-9a-f-]{36}\.jpg$/)
    expect(storage.keys()).toEqual([...keys].sort())
  })

  it('put thứ 2 lỗi ⇒ dọn ảnh đã ghi', async () => {
    // putCount của InMemoryStorage là bộ đếm tích lũy: dùng kho mới để đếm từ 0
    const fresh = new InMemoryStorage({
      secret: 'x'.repeat(32),
      clock: fixedClock(NOW.toISOString())
    })
    fresh.failPutAt = 2
    await expect(
      savePhotos(fresh, [jpegBase64(), jpegBase64(), jpegBase64()], NOW)
    ).rejects.toThrow()
    expect(fresh.keys()).toEqual([])
  })

  it('ảnh thứ 2 không phải JPEG ⇒ invalid_image, không ghi ảnh nào', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64')
    await expect(savePhotos(storage, [jpegBase64(), png], NOW)).rejects.toMatchObject({
      code: 'invalid_image'
    })
    expect(storage.keys()).toEqual([])
  })
})

describe('deleteUnreferencedPhotos', () => {
  it('giữ khóa còn được dòng khác dùng, xóa phần còn lại', async () => {
    const [k1, k2] = await savePhotos(storage, [jpegBase64(), jpegBase64()], NOW)
    const room = await makeTarget(prisma)
    await createEvaluation(prisma, { targetId: room.id, photoKeys: [k1!] })
    await deleteUnreferencedPhotos({ prisma, storage, logger: { warn: () => {} } }, [k1!, k2!])
    expect(storage.keys()).toEqual([k1])
  })

  it('lỗi kho chỉ ghi cảnh báo, không ném', async () => {
    const warns: unknown[] = []
    const bad = Object.assign(Object.create(storage), {
      deleteMany: async () => {
        throw new Error('disk')
      }
    }) as InMemoryStorage
    await expect(
      deleteUnreferencedPhotos({ prisma, storage: bad, logger: { warn: (o) => warns.push(o) } }, [
        'evaluations/2026/12/x.jpg'
      ])
    ).resolves.toBeUndefined()
    expect(warns).toHaveLength(1)
  })
})

describe('ảnh bằng chứng đề nghị', () => {
  it('photoKey appeals: năm/tháng theo giờ VN', () => {
    expect(photoKey('appeals', NOW, 'u')).toBe('appeals/2026/12/u.jpg')
  })

  it('khóa còn là evidenceKey của một đề nghị thì không bị xóa', async () => {
    const [k] = await savePhotos(storage, [jpegBase64()], NOW, 'appeals')
    const e = await createEvaluation(prisma, { score: 3 })
    await createAppeal(prisma, { evaluationId: e.id, evidenceKey: k! })
    await deleteUnreferencedPhotos({ prisma, storage, logger: { warn: () => {} } }, [k!])
    expect(storage.keys()).toEqual([k])
  })
})
