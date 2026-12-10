import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fixedClock } from '../../src/lib/clock'
import { LocalDiskStorage } from '../../src/lib/storage'
import type { StoredObject } from '../../src/lib/storage'

async function readAll(obj: StoredObject, range?: { start: number; end: number }) {
  const chunks: Uint8Array[] = []
  for await (const c of obj.stream(range)) chunks.push(new Uint8Array(c as Uint8Array))
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

describe('LocalDiskStorage', () => {
  let dir: string
  let storage: LocalDiskStorage
  const bytes = new Uint8Array(100).map((_, i) => i)
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'sotd-storage-'))
    storage = new LocalDiskStorage({
      rootDir: dir,
      secret: 'test-file-url-secret-0123456789abcdef',
      clock: fixedClock('2026-12-09T02:00:00Z')
    })
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('put rồi open đọc lại đủ byte, tạo thư mục con, không để lại .tmp', async () => {
    await storage.put('evaluations/2026/12/a.jpg', bytes, 'image/jpeg')
    const obj = await storage.open('evaluations/2026/12/a.jpg')
    expect(obj?.size).toBe(100)
    expect(Array.from(await readAll(obj!))).toEqual(Array.from(bytes))
    expect(await readdir(join(dir, 'evaluations/2026/12'))).toEqual(['a.jpg'])
  })

  it('khóa không hợp lệ bị từ chối', async () => {
    for (const key of ['../../etc/passwd', 'a/../../x', '/abs.jpg', 'A.JPG', 'a//b.jpg', '']) {
      await expect(storage.put(key, bytes, 'image/jpeg')).rejects.toMatchObject({
        code: 'invalid_key'
      })
      expect(await storage.open(key)).toBeNull()
    }
  })

  it('delete khóa không có không lỗi; deleteMany xóa cả hai', async () => {
    await expect(storage.delete('nope/x.jpg')).resolves.toBeUndefined()
    await storage.put('a/k1.jpg', bytes, 'image/jpeg')
    await storage.put('a/k2.jpg', bytes, 'image/jpeg')
    await storage.deleteMany(['a/k1.jpg', 'a/k2.jpg'])
    expect(await storage.open('a/k1.jpg')).toBeNull()
    expect(await storage.open('a/k2.jpg')).toBeNull()
  })

  it('stream theo range trả đúng 10 byte', async () => {
    await storage.put('a/r.jpg', bytes, 'image/jpeg')
    const obj = await storage.open('a/r.jpg')
    const part = await readAll(obj!, { start: 10, end: 19 })
    expect(Array.from(part)).toEqual(Array.from(bytes.slice(10, 20)))
  })

  it('deletePrefix xóa đúng thư mục, trả số file, không đụng thư mục khác', async () => {
    await storage.put('evaluations/2026/10/a.jpg', bytes, 'image/jpeg')
    await storage.put('evaluations/2026/10/b.jpg', bytes, 'image/jpeg')
    await storage.put('evaluations/2026/11/c.jpg', bytes, 'image/jpeg')
    await expect(storage.deletePrefix('evaluations/2026/10')).resolves.toBe(2)
    await expect(readdir(join(dir, 'evaluations/2026/10'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
    expect(await storage.open('evaluations/2026/11/c.jpg')).not.toBeNull()
    await expect(storage.deletePrefix('evaluations/2026/10')).resolves.toBe(0)
    await expect(storage.deletePrefix('evaluations/2026/1')).resolves.toBe(0)
    expect(await storage.open('evaluations/2026/11/c.jpg')).not.toBeNull()
  })

  it('deletePrefix từ chối prefix không an toàn', async () => {
    for (const p of ['../x', 'evaluations/../..', '', '/abs', 'a//b']) {
      await expect(storage.deletePrefix(p)).rejects.toMatchObject({ code: 'invalid_key' })
    }
  })
})
