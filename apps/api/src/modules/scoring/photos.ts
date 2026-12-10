import { randomUUID } from 'node:crypto'
import { vnDayKey } from '@sotd/shared'
import { decodeJpegBase64 } from '../../lib/images'
import type { Prisma } from '../../generated/prisma/client.js'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'

export type PhotoPrefix = 'evaluations' | 'appeals'

/** `<prefix>/<yyyy>/<mm>/<id>.jpg` — năm/tháng theo giờ VN. */
export function photoKey(prefix: PhotoPrefix, now: Date, id: string = randomUUID()): string {
  const [yyyy, mm] = vnDayKey(now).split('-')
  return `${prefix}/${yyyy}/${mm}/${id}.jpg`
}

export function evaluationPhotoKey(now: Date, id: string = randomUUID()): string {
  return photoKey('evaluations', now, id)
}

/** Khóa ảnh bằng chứng của các đề nghị thuộc những dòng điểm khớp `where` (gọi trước khi xóa dòng). */
export async function collectEvidenceKeys(
  db: PrismaClient | Prisma.TransactionClient,
  where: Prisma.EvaluationWhereInput
): Promise<string[]> {
  const rows = await db.appeal.findMany({
    where: { evidenceKey: { not: null }, evaluation: where },
    select: { evidenceKey: true }
  })
  return rows.flatMap((r) => (r.evidenceKey ? [r.evidenceKey] : []))
}

/**
 * Giải mã tất cả ảnh trước (ảnh hỏng ⇒ không ghi gì), rồi ghi lần lượt.
 * Một lần ghi lỗi ⇒ xóa các khóa đã ghi rồi ném lại lỗi.
 */
export async function savePhotos(
  storage: ObjectStorage,
  imagesBase64: string[],
  now: Date,
  prefix: PhotoPrefix = 'evaluations'
): Promise<string[]> {
  const decoded = imagesBase64.map((s) => decodeJpegBase64(s))
  const written: string[] = []
  try {
    for (const data of decoded) {
      const key = photoKey(prefix, now)
      await storage.put(key, data, 'image/jpeg')
      written.push(key)
    }
  } catch (e) {
    await storage.deleteMany(written).catch(() => undefined)
    throw e
  }
  return written
}

/** Xóa các khóa không còn dòng điểm nào tham chiếu. Lỗi kho chỉ cảnh báo. */
export async function deleteUnreferencedPhotos(
  deps: {
    prisma: PrismaClient
    storage: ObjectStorage
    logger: { warn(obj: unknown, msg?: string): void }
  },
  keys: string[]
): Promise<void> {
  const unique = [...new Set(keys)]
  if (unique.length === 0) return
  try {
    const rows = await deps.prisma.evaluation.findMany({
      where: { photoKeys: { hasSome: unique } },
      select: { photoKeys: true }
    })
    const evidence = await deps.prisma.appeal.findMany({
      where: { evidenceKey: { in: unique } },
      select: { evidenceKey: true }
    })
    const used = new Set([
      ...rows.flatMap((r) => r.photoKeys),
      ...evidence.flatMap((a) => (a.evidenceKey ? [a.evidenceKey] : []))
    ])
    const orphan = unique.filter((k) => !used.has(k))
    if (orphan.length > 0) await deps.storage.deleteMany(orphan)
  } catch (err) {
    deps.logger.warn({ err, keys: unique }, 'Không dọn được ảnh chấm điểm')
  }
}
