import { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'

export type Db = PrismaClient | Prisma.TransactionClient

export const SECTION_OTHER = 'Nhiệm vụ khác'

export const forbidden = () =>
  new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
export const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy phiếu đánh giá')
export const conflict = (members?: { userId: string; fullName: string }[]) =>
  new HttpError(
    409,
    'evaluation_conflict',
    'Phiếu vừa được cập nhật, hãy tải lại',
    members ? { members } : undefined
  )
export const invalidStatus = (message: string) => new HttpError(409, 'invalid_status', message)
export const invalidScore = (message: string) => new HttpError(400, 'invalid_score', message)

export const num = (d: Prisma.Decimal | number): number => Number(d)

/** Khóa dòng phiếu theo thứ tự id để hai giao dịch không khóa chéo nhau. */
export async function lockEvaluations(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const sorted = [...new Set(ids)].sort()
  await tx.$queryRaw`SELECT id FROM "StaffEvaluation" WHERE id IN (${Prisma.join(
    sorted.map((id) => Prisma.sql`${id}::uuid`)
  )}) ORDER BY id FOR UPDATE`
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
}

export type Setting = { assignDay: number; selfDay: number; teamDay: number }

export async function loadSetting(db: Db): Promise<Setting> {
  const s = await db.staffEvalSetting.findUnique({ where: { id: 1 } })
  return { assignDay: s?.assignDay ?? 5, selfDay: s?.selfDay ?? 2, teamDay: s?.teamDay ?? 5 }
}

/** Deadlock hoặc lỗi tuần tự hóa của Postgres: người dùng chỉ cần tải lại rồi thử lại. */
export function isRetryableConflict(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034') return true
  const text =
    err instanceof Error
      ? `${err.message} ${JSON.stringify((err as { meta?: unknown }).meta ?? '')}`
      : ''
  return /deadlock detected|40P01|40001|could not serialize/i.test(text)
}

/** Giao dịch dài (giao việc, duyệt nhiều phiếu): 20 giây. */
export const LONG_TX = { timeout: 20_000, maxWait: 10_000 } as const
