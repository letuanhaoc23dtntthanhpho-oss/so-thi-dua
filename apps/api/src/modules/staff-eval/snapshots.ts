import { addMonths, vnMonthKey } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'

type Tx = Prisma.TransactionClient

export type MemberProfileInput = {
  departmentId?: string | null
  positionId?: string | null
  isContract?: boolean
}

export type DeptChange = {
  userId: string
  fullName: string
  from: string | null
  to: string | null
}

/**
 * Ghi hồ sơ nhân sự (chỉ các trường được truyền) rồi cập nhật bản chụp tổ, vị trí, công thức của
 * phiếu DRAFT tháng này và tháng sau mà chưa có SELF. Dùng chung cho màn Cấu hình và nhập Excel.
 * Trả về thay đổi tổ (null nếu tổ không đổi).
 */
export async function applyMemberProfile(
  tx: Tx,
  userId: string,
  input: MemberProfileInput,
  now: Date
): Promise<DeptChange | null> {
  const before = await tx.staffProfile.findUnique({
    where: { userId },
    select: { department: { select: { id: true, name: true } } }
  })
  await tx.staffProfile.upsert({
    where: { userId },
    create: { userId, ...input },
    update: input
  })
  const profile = await tx.staffProfile.findUniqueOrThrow({
    where: { userId },
    select: {
      department: { select: { id: true, name: true } },
      position: { select: { id: true, name: true, formula: true } },
      user: { select: { fullName: true, role: true } }
    }
  })

  const cur = vnMonthKey(now)
  const drafts = await tx.staffEvaluation.findMany({
    where: {
      userId,
      month: { in: [cur, addMonths(cur, 1)] },
      status: 'DRAFT',
      stages: { none: { stage: 'SELF' } }
    },
    select: { id: true }
  })
  if (drafts.length > 0) {
    const role = profile.user.role
    await tx.staffEvaluation.updateMany({
      where: { id: { in: drafts.map((d) => d.id) } },
      data: {
        departmentId: profile.department?.id ?? null,
        departmentName: profile.department?.name ?? null,
        positionId: profile.position?.id ?? null,
        positionName: profile.position?.name ?? null,
        formula:
          profile.position?.formula ??
          (role === 'PRINCIPAL' || role === 'VICE_PRINCIPAL' ? 'MANAGER' : 'STAFF')
      }
    })
  }

  const from = before?.department?.name ?? null
  const to = profile.department?.name ?? null
  return (before?.department?.id ?? null) === (profile.department?.id ?? null)
    ? null
    : { userId, fullName: profile.user.fullName, from, to }
}

export const deptChangeText = (c: DeptChange): string =>
  `${c.fullName}: chuyển từ ${c.from ? `tổ ${c.from}` : 'chưa có tổ'} sang ${c.to ? `tổ ${c.to}` : 'chưa có tổ'}`
