import { createReadStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, relative, resolve, sep } from 'node:path'
import { HttpError } from '../http-error'
import type { Clock } from '../clock'
import { isSafeKey } from './keys'
import { FILE_URL_TTL_S, signFileUrl } from './signing'
import type { ObjectStorage, StoredObject } from './types'

export class LocalDiskStorage implements ObjectStorage {
  private readonly root: string

  constructor(private readonly o: { rootDir: string; secret: string; clock: Clock }) {
    this.root = resolve(o.rootDir)
  }

  private pathOf(key: string): string | null {
    if (!isSafeKey(key)) return null
    const full = resolve(this.root, key)
    return full.startsWith(this.root + sep) ? full : null
  }

  private pathOrThrow(key: string): string {
    const p = this.pathOf(key)
    if (!p) throw new HttpError(400, 'invalid_key', 'Khóa tệp không hợp lệ')
    return p
  }

  async put(key: string, data: Uint8Array, _mime: string): Promise<void> {
    const dest = this.pathOrThrow(key)
    await mkdir(dirname(dest), { recursive: true })
    const tmp = `${dest}.${randomUUID()}.tmp`
    try {
      await writeFile(tmp, data)
      await rename(tmp, dest)
    } catch (error) {
      await unlink(tmp).catch(() => undefined)
      throw error
    }
  }

  signGetUrl(key: string, opts?: { downloadName?: string }): string {
    this.pathOrThrow(key)
    const exp = Math.floor(this.o.clock.now().getTime() / 1000) + FILE_URL_TTL_S
    return signFileUrl(this.o.secret, key, exp, opts?.downloadName)
  }

  async delete(key: string): Promise<void> {
    const p = this.pathOrThrow(key)
    await unlink(p).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
    })
  }

  async deleteMany(keys: string[]): Promise<void> {
    for (const key of keys) await this.delete(key)
  }

  async deletePrefix(prefix: string): Promise<number> {
    const dir = this.pathOrThrow(prefix)
    const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []
        throw error
      }
    )
    const count = entries.filter((e) => e.isFile()).length
    await rm(dir, { recursive: true, force: true })
    return count
  }

  async list(prefix: string): Promise<string[]> {
    const dir = this.pathOrThrow(prefix)
    const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []
        throw error
      }
    )
    return entries
      .filter((e) => e.isFile())
      .map((e) => `${prefix}/${relative(dir, resolve(e.parentPath, e.name)).split(sep).join('/')}`)
      .filter((k) => !k.endsWith('.tmp'))
  }

  async open(key: string): Promise<StoredObject | null> {
    const p = this.pathOf(key)
    if (!p) return null
    const st = await stat(p).catch(() => null)
    if (!st || !st.isFile()) return null
    return {
      size: st.size,
      stream: (range) => createReadStream(p, range ? { start: range.start, end: range.end } : {})
    }
  }
}
