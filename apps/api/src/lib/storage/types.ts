import type { Readable } from 'node:stream'

export type StoredObject = {
  size: number
  stream(range?: { start: number; end: number }): Readable
}

export interface ObjectStorage {
  put(key: string, data: Uint8Array, mime: string): Promise<void>
  signGetUrl(key: string, opts?: { downloadName?: string }): string
  delete(key: string): Promise<void>
  deleteMany(keys: string[]): Promise<void>
  deletePrefix(prefix: string): Promise<number>
  open(key: string): Promise<StoredObject | null>
}
