import { Readable } from 'node:stream'
import { HttpError } from '../http-error'
import type { Clock } from '../clock'
import { isSafeKey } from './keys'
import { FILE_URL_TTL_S, signFileUrl } from './signing'
import type { ObjectStorage, StoredObject } from './types'

export class InMemoryStorage implements ObjectStorage {
  private readonly files = new Map<string, Uint8Array>()
  private putCount = 0
  afterPut?: (key: string) => Promise<void>
  failPutAt?: number

  constructor(private readonly o: { secret: string; clock: Clock }) {}

  private check(key: string): void {
    if (!isSafeKey(key)) throw new HttpError(400, 'invalid_key', 'Khóa tệp không hợp lệ')
  }

  keys(): string[] {
    return [...this.files.keys()].sort()
  }

  async put(key: string, data: Uint8Array, _mime: string): Promise<void> {
    this.check(key)
    this.putCount += 1
    if (this.failPutAt !== undefined && this.putCount === this.failPutAt) {
      throw new Error('storage down')
    }
    this.files.set(key, new Uint8Array(data))
    if (this.afterPut) await this.afterPut(key)
  }

  signGetUrl(key: string, opts?: { downloadName?: string }): string {
    this.check(key)
    const exp = Math.floor(this.o.clock.now().getTime() / 1000) + FILE_URL_TTL_S
    return signFileUrl(this.o.secret, key, exp, opts?.downloadName)
  }

  async delete(key: string): Promise<void> {
    this.check(key)
    this.files.delete(key)
  }

  async deleteMany(keys: string[]): Promise<void> {
    for (const key of keys) await this.delete(key)
  }

  async deletePrefix(prefix: string): Promise<number> {
    this.check(prefix)
    let n = 0
    for (const k of [...this.files.keys()]) {
      if (k.startsWith(prefix + '/')) {
        this.files.delete(k)
        n += 1
      }
    }
    return n
  }

  async list(prefix: string): Promise<string[]> {
    this.check(prefix)
    return this.keys().filter((k) => k.startsWith(prefix + '/'))
  }

  async open(key: string): Promise<StoredObject | null> {
    if (!isSafeKey(key)) return null
    const data = this.files.get(key)
    if (!data) return null
    return {
      size: data.length,
      stream: (range) => Readable.from([range ? data.subarray(range.start, range.end + 1) : data])
    }
  }
}
