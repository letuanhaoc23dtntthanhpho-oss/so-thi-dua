import { deletedAccountPurgeCutoff } from '@sotd/shared'
import type { RetentionStep } from './retention'

/**
 * Xóa hẳn tài khoản đã xóa mềm quá 12 tháng (Q4, D-72). Bỏ qua người còn "đang ở ngoài".
 * Phiên, OTP, đơn ra ngoài, lượt đọc, push xóa theo Cascade; dòng điểm đã chấm,
 * thông báo đã đăng, vị trí GVCN/lớp trưởng/trưởng bộ môn giữ nguyên (SetNull / bản chụp tên).
 * Đề nghị xem lại do chính họ gửi bị xóa cùng ảnh bằng chứng.
 */
export const deletedAccountsStep: RetentionStep = {
  name: 'deletedAccounts',
  async run(deps, now) {
    const cutoff = deletedAccountPurgeCutoff(now)
    const candidates = await deps.prisma.user.findMany({
      where: {
        deletedAt: { lt: cutoff },
        NOT: { leaveRequests: { some: { outAt: { not: null }, returnedAt: null } } }
      },
      select: { id: true }
    })
    if (candidates.length === 0) return 0
    const ids = candidates.map((u) => u.id)
    const evidenceKeys = await deps.prisma.$transaction(async (tx) => {
      const appeals = await tx.appeal.findMany({
        where: { submittedById: { in: ids } },
        select: { id: true, evidenceKey: true }
      })
      await tx.appeal.deleteMany({ where: { id: { in: appeals.map((a) => a.id) } } })
      await tx.user.deleteMany({ where: { id: { in: ids } } })
      return appeals.map((a) => a.evidenceKey).filter((k): k is string => k !== null)
    })
    if (evidenceKeys.length > 0) await deps.storage.deleteMany(evidenceKeys)
    return ids.length
  }
}

export const UNVERIFIED_TTL_MS = 24 * 3_600_000

/**
 * Xóa hẳn tài khoản đăng ký quá 24 giờ mà chưa xác minh email (trả chỗ email/CCCD đã giữ).
 * Hồ sơ học sinh, OTP, phiên xóa theo Cascade.
 */
export const unverifiedAccountsStep: RetentionStep = {
  name: 'unverifiedAccounts',
  async run(deps, now) {
    const r = await deps.prisma.user.deleteMany({
      where: {
        status: 'UNVERIFIED',
        emailVerifiedAt: null,
        createdAt: { lt: new Date(now.getTime() - UNVERIFIED_TTL_MS) }
      }
    })
    return r.count
  }
}
