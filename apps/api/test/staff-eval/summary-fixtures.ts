import { staffEvalRank, type StaffEvalRank } from '@sotd/shared'
import type { PrismaClient } from '../../src/lib/prisma'
import type { World } from './world'

type Who = { user: { id: string; fullName: string } }

export type EvalOpts = {
  status?: 'DRAFT' | 'SUBMITTED' | 'REVIEWED' | 'APPROVED'
  /** Không ghi chặng nào (phiếu chưa chấm). */
  noStage?: boolean
  stage?: 'FINAL' | 'SELF'
  excludedReason?: string | null
  deptId?: string | null
  deptName?: string | null
  position?: 'gv' | 'pht' | 'ht'
  fullName?: string
  rank?: StaffEvalRank
}

/** Ghi thẳng một phiếu tháng (mặc định đã duyệt) cùng chặng có điểm `total`. */
export async function mkEval(
  prisma: PrismaClient,
  w: World,
  who: Who,
  month: string,
  total: number | null,
  opts: EvalOpts = {}
) {
  const pos = opts.position === 'pht' ? w.posPht : opts.position === 'ht' ? w.posHt : w.posGv
  const status = opts.status ?? 'APPROVED'
  const id = who.user.id
  const dept =
    id === w.gv2.user.id || id === w.leadB.user.id
      ? w.t2
      : id === w.vp1.user.id || id === w.ht.user.id
        ? null
        : w.t1
  const deptId = opts.deptId !== undefined ? opts.deptId : (dept?.id ?? null)
  const deptName = opts.deptName !== undefined ? opts.deptName : (dept?.name ?? null)
  const ev = await prisma.staffEvaluation.create({
    data: {
      userId: id,
      month,
      status,
      fullName: opts.fullName ?? who.user.fullName,
      departmentId: deptId,
      departmentName: deptName,
      positionId: pos.id,
      positionName: pos.name,
      formula: opts.position === 'pht' || opts.position === 'ht' ? 'MANAGER' : 'STAFF',
      excludedReason: opts.excludedReason ?? null,
      approvedAt: status === 'APPROVED' ? new Date('2026-12-01T00:00:00Z') : null,
      firstSubmittedAt: status === 'DRAFT' ? null : new Date('2026-12-01T00:00:00Z')
    }
  })
  if (total !== null && !opts.noStage) await mkStage(prisma, ev.id, total, opts)
  return ev
}

export async function mkStage(
  prisma: PrismaClient,
  evaluationId: string,
  total: number,
  opts: { stage?: 'FINAL' | 'SELF'; rank?: StaffEvalRank } = {}
) {
  await prisma.staffEvalStage.create({
    data: {
      evaluationId,
      stage: opts.stage ?? 'FINAL',
      data: { criteria: [], tasks: [], orgPct: null, unityPct: null },
      totals: totalsOf(total, opts.rank),
      savedByName: 'Hiệu trưởng',
      savedAt: new Date('2026-12-01T00:00:00Z')
    }
  })
}

export const totalsOf = (total: number, rank?: StaffEvalRank) => ({
  common: 30,
  work: Math.round((total - 30) * 100) / 100,
  total,
  a: null,
  b: null,
  c: null,
  d: null,
  rank: rank ?? staffEvalRank(total)
})

/** Đổi điểm chặng của mọi phiếu của `userId` (tháng tùy chọn). */
export async function setTotal(
  prisma: PrismaClient,
  userId: string,
  total: number,
  month?: string
) {
  await prisma.staffEvalStage.updateMany({
    where: { evaluation: { userId, ...(month ? { month } : {}) } },
    data: { totals: totalsOf(total) }
  })
}

export const item = (
  userId: string,
  rank: StaffEvalRank,
  average: number,
  reason: string | null = null
) => ({ userId, rank, average, reason })
