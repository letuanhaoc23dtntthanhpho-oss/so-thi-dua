import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'
import {
  ConversionRejectedError,
  ConverterUnavailableError,
  type OfficeConverter
} from '../../lib/office-converter'

export const PREVIEW_MAX_ATTEMPTS = 3
const BATCH = 20

export type AttachmentPreviews = {
  enabled: boolean
  /** Yêu cầu chạy một lượt (không chờ). Không bao giờ ném. */
  kick(): void
  /** Chạy và chờ xong (kể cả vòng chạy thêm nếu có kick giữa chừng). Không bao giờ ném. */
  drain(): Promise<void>
  /** Hủy lượt đang chạy, chờ xong; tệp đang chuyển giữ PENDING và được trả lại lần đếm. */
  stop(): Promise<void>
}

type Logger = {
  info(obj: unknown, msg?: string): void
  warn(obj: unknown, msg?: string): void
  error?(obj: unknown, msg?: string): void
}

async function readAll(stream: AsyncIterable<unknown>): Promise<Uint8Array> {
  const chunks: Buffer[] = []
  for await (const c of stream) chunks.push(Buffer.from(c as Uint8Array))
  return Buffer.concat(chunks)
}

export function createAttachmentPreviews(deps: {
  prisma: PrismaClient
  storage: ObjectStorage
  converter: OfficeConverter | null
  logger: Logger
}): AttachmentPreviews {
  const { prisma, storage, converter, logger } = deps
  let running: Promise<void> | null = null
  let rerun = false
  let stopped = false
  const ac = new AbortController()

  const refund = (id: string) =>
    prisma.announcementAttachment
      .updateMany({
        where: { id, previewState: 'PENDING', previewAttempts: { gt: 0 } },
        data: { previewAttempts: { decrement: 1 } }
      })
      .catch((err) =>
        logger.warn({ err, attachmentId: id }, 'Không trả lại được lần đếm chuyển đổi')
      )

  const fail = (id: string) =>
    prisma.announcementAttachment.updateMany({
      where: { id, previewState: 'PENDING' },
      data: { previewState: 'FAILED' }
    })

  /** 'done' | 'unavailable' (dừng cả lượt) | 'aborted' */
  async function processOne(att: {
    id: string
    announcementId: string
    storageKey: string
    previewAttempts: number
  }): Promise<'done' | 'unavailable' | 'aborted'> {
    if (!converter) return 'unavailable'
    const attempts = att.previewAttempts + 1
    if (att.previewAttempts >= PREVIEW_MAX_ATTEMPTS) {
      // Đã thử đủ (vd. tiến trình sập giữa chừng nhiều lần).
      await fail(att.id)
      return 'done'
    }
    const ext = att.storageKey.slice(att.storageKey.lastIndexOf('.') + 1)
    if (ac.signal.aborted) return 'aborted'
    // Đếm TRƯỚC khi gửi: tệp làm sập bộ chuyển đổi không lặp vô hạn.
    const claimed = await prisma.announcementAttachment.updateMany({
      where: { id: att.id, previewState: 'PENDING' },
      data: { previewAttempts: { increment: 1 } }
    })
    if (claimed.count === 0) return 'done' // đã bị xóa
    try {
      const obj = await storage.open(att.storageKey)
      if (!obj) {
        await fail(att.id)
        return 'done'
      }
      const data = await readAll(obj.stream())
      const pdf = await converter.toPdf({ ext, data, signal: ac.signal })
      const previewKey = `announcements/${att.announcementId}/${randomUUID()}.pdf`
      await storage.put(previewKey, pdf, 'application/pdf')
      let ok = false
      try {
        const r = await prisma.announcementAttachment.updateMany({
          where: { id: att.id, previewState: 'PENDING' },
          data: { previewState: 'READY', previewKey }
        })
        ok = r.count > 0
      } finally {
        // Tệp đã bị xóa giữa chừng (hoặc ghi DB lỗi): không để lại PDF mồ côi.
        if (!ok) await storage.delete(previewKey).catch(() => undefined)
      }
      return 'done'
    } catch (err) {
      if (err instanceof ConverterUnavailableError) {
        await refund(att.id)
        return 'unavailable'
      }
      if (ac.signal.aborted) {
        await refund(att.id)
        return 'aborted'
      }
      if (err instanceof ConversionRejectedError) {
        logger.warn({ attachmentId: att.id }, 'Bộ chuyển đổi từ chối tệp')
        await fail(att.id)
        return 'done'
      }
      logger.warn({ err, attachmentId: att.id, attempts }, 'Chuyển tệp sang PDF lỗi')
      // Thử lại ở lượt sau (cron 2 phút hoặc lần tải lên kế tiếp), không giữ hàng đợi của tệp khác.
      if (attempts >= PREVIEW_MAX_ATTEMPTS) await fail(att.id)
      return 'done'
    }
  }

  async function pass(): Promise<void> {
    const seen: string[] = []
    for (;;) {
      if (ac.signal.aborted) return
      const batch = await prisma.announcementAttachment.findMany({
        where: { previewState: 'PENDING', id: { notIn: seen } },
        orderBy: [{ previewAttempts: 'asc' }, { createdAt: 'asc' }],
        take: BATCH,
        select: { id: true, announcementId: true, storageKey: true, previewAttempts: true }
      })
      if (batch.length === 0) return
      for (const att of batch) {
        seen.push(att.id)
        try {
          const r = await processOne(att)
          if (r !== 'done') return
        } catch (err) {
          // Lỗi kho/DB của một tệp không chặn tệp sau.
          logger.warn({ err, attachmentId: att.id }, 'Xử lý bản xem của tệp lỗi')
        }
      }
    }
  }

  async function loop(): Promise<void> {
    try {
      do {
        rerun = false
        try {
          await pass()
        } catch (err) {
          logger.warn({ err }, 'Lượt chuyển bản xem lỗi')
        }
      } while (rerun && !stopped)
    } finally {
      running = null
    }
  }

  function kick(): void {
    if (!converter || stopped) return
    if (running) {
      rerun = true
      return
    }
    running = loop()
  }

  return {
    enabled: converter !== null,
    kick,
    async drain() {
      kick()
      if (running) await running
    },
    async stop() {
      stopped = true
      ac.abort()
      if (running) await running
    }
  }
}
