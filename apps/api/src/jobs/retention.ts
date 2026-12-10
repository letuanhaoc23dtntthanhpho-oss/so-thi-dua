import { retentionCutoff, vnDayKey } from '@sotd/shared'
import type { Clock } from '../lib/clock'
import type { PrismaClient } from '../lib/prisma'
import type { ObjectStorage } from '../lib/storage'
import { deletedAccountsStep } from './account-retention'
import { announcementsStep } from './announcement-retention'
import { leaveRequestsStep } from './leave-retention'
import { collectEvidenceKeys, deleteUnreferencedPhotos } from '../modules/scoring/photos'

export type RetentionDeps = {
  prisma: PrismaClient
  storage: ObjectStorage
  clock: Clock
  logger: { info(obj: unknown, msg?: string): void; warn(obj: unknown, msg?: string): void }
}

export type RetentionStep = {
  name: string
  /** Trả số bản ghi/file đã xóa. */
  run(deps: RetentionDeps, now: Date): Promise<number>
}

export type RetentionResult = { cutoff: Date; results: Record<string, number | null> }

export const RETENTION_CHUNK = 500
export const OTP_KEEP_AFTER_EXPIRY_MS = 86_400_000
export const AI_USAGE_KEEP_MS = 86_400_000
export const PHOTO_SWEEP_MONTHS = 24

/** Thư mục ảnh của `months` tháng, lùi từ tháng thứ 2 trước tháng VN của `cutoff` (chừa 1 tháng an toàn). */
export function photoMonthPrefixesBefore(
  cutoff: Date,
  months: number = PHOTO_SWEEP_MONTHS
): string[] {
  const [y, m] = vnDayKey(cutoff).split('-').map(Number) as [number, number]
  const base = y * 12 + (m - 1)
  const out: string[] = []
  for (let k = 2; k <= months + 1; k++) {
    const idx = base - k
    const yyyy = Math.floor(idx / 12)
    const mm = String((idx % 12) + 1).padStart(2, '0')
    out.push(`evaluations/${yyyy}/${mm}`, `appeals/${yyyy}/${mm}`)
  }
  return out
}

export const evaluationsStep: RetentionStep = {
  name: 'evaluations',
  async run(deps, now) {
    const cutoff = retentionCutoff(now)
    let total = 0
    for (;;) {
      const rows = await deps.prisma.evaluation.findMany({
        where: { createdAt: { lt: cutoff } },
        select: { id: true, photoKeys: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: RETENTION_CHUNK
      })
      if (rows.length === 0) break
      const ids = rows.map((r) => r.id)
      const evidenceKeys = await deps.prisma.$transaction(async (tx) => {
        const keys = await collectEvidenceKeys(tx, { id: { in: ids } })
        await tx.evaluation.deleteMany({ where: { id: { in: ids } } })
        return keys
      })
      total += rows.length
      await deleteUnreferencedPhotos(deps, [...rows.flatMap((r) => r.photoKeys), ...evidenceKeys])
    }
    return total
  }
}

export const scoringBatchesStep: RetentionStep = {
  name: 'scoringBatches',
  async run(deps, now) {
    const r = await deps.prisma.scoringBatch.deleteMany({
      where: { createdAt: { lt: retentionCutoff(now) }, evaluations: { none: {} } }
    })
    return r.count
  }
}

export const photoFoldersStep: RetentionStep = {
  name: 'photoFolders',
  async run(deps, now) {
    let total = 0
    for (const p of photoMonthPrefixesBefore(retentionCutoff(now))) {
      total += await deps.storage.deletePrefix(p)
    }
    return total
  }
}

export const sessionsStep: RetentionStep = {
  name: 'sessions',
  async run(deps, now) {
    return (await deps.prisma.authSession.deleteMany({ where: { expiresAt: { lte: now } } })).count
  }
}

export const emailOtpsStep: RetentionStep = {
  name: 'emailOtps',
  async run(deps, now) {
    const before = new Date(now.getTime() - OTP_KEEP_AFTER_EXPIRY_MS)
    return (await deps.prisma.emailOtp.deleteMany({ where: { expiresAt: { lt: before } } })).count
  }
}

export const aiUsagesStep: RetentionStep = {
  name: 'aiUsages',
  async run(deps, now) {
    const before = new Date(now.getTime() - AI_USAGE_KEEP_MS)
    return (await deps.prisma.aiUsage.deleteMany({ where: { createdAt: { lt: before } } })).count
  }
}

export const retentionSteps: RetentionStep[] = [
  evaluationsStep,
  scoringBatchesStep,
  photoFoldersStep,
  sessionsStep,
  emailOtpsStep,
  aiUsagesStep,
  leaveRequestsStep,
  announcementsStep,
  deletedAccountsStep
]

export async function runRetention(
  deps: RetentionDeps,
  steps: RetentionStep[] = retentionSteps
): Promise<RetentionResult> {
  const now = deps.clock.now()
  const results: Record<string, number | null> = {}
  for (const step of steps) {
    try {
      results[step.name] = await step.run(deps, now)
    } catch (err) {
      results[step.name] = null
      deps.logger.warn({ err, step: step.name }, 'Bước dọn dữ liệu bị lỗi')
    }
  }
  const cutoff = retentionCutoff(now)
  deps.logger.info({ cutoff, results }, 'Dọn dữ liệu cũ xong')
  return { cutoff, results }
}
