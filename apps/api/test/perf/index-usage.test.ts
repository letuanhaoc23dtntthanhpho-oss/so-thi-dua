import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'

const prisma = createPrisma(process.env.DATABASE_URL!)
const ID = '00000000-0000-4000-8000-000000000001'

interface PlanNode {
  'Node Type': string
  'Relation Name'?: string
  Plans?: PlanNode[]
}

function collectSeqScans(node: PlanNode, out: string[]): void {
  if (node['Node Type'] === 'Seq Scan' && node['Relation Name']) out.push(node['Relation Name'])
  for (const child of node.Plans ?? []) collectSeqScans(child, out)
}

/** Danh sách bảng bị Seq Scan khi tắt seqscan (tất định, không cần dữ liệu lớn). */
export async function seqScans(client: PrismaClient, sql: string): Promise<string[]> {
  return client.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off')
    const rows = await tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': Array<{ Plan: PlanNode }> }>>(
      `EXPLAIN (FORMAT JSON) ${sql}`
    )
    const out: string[] = []
    for (const entry of rows[0]?.['QUERY PLAN'] ?? []) collectSeqScans(entry.Plan, out)
    return out
  })
}

const cases: Array<[string, string, string]> = [
  [
    'Evaluation',
    'tuần theo createdAt',
    `SELECT id FROM "Evaluation" WHERE "createdAt" >= '2026-12-06T17:00:00Z' AND "createdAt" < '2026-12-13T17:00:00Z' ORDER BY "createdAt" DESC LIMIT 50`
  ],
  [
    'Evaluation',
    'ảnh còn được tham chiếu (photoKeys)',
    `SELECT 1 FROM "Evaluation" WHERE "photoKeys" && ARRAY['evaluations/2026/12/a.jpg']::text[] LIMIT 1`
  ],
  [
    'Evaluation',
    'phòng theo thời gian',
    `SELECT id FROM "Evaluation" WHERE "roomId" = '${ID}' AND "createdAt" >= '2026-12-08T17:00:00Z'`
  ],
  [
    'AuthSession',
    'dọn phiên hết hạn',
    `DELETE FROM "AuthSession" WHERE "expiresAt" <= '2026-12-09T02:00:00Z'`
  ],
  [
    'EmailOtp',
    'dọn OTP hết hạn',
    `DELETE FROM "EmailOtp" WHERE "expiresAt" < '2026-12-08T02:00:00Z'`
  ],
  [
    'EmailOtp',
    'OTP mới nhất theo mục đích',
    `SELECT id FROM "EmailOtp" WHERE "userId" = '${ID}' AND "purpose" = 'RESET_PASSWORD' AND "consumedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 1`
  ],
  [
    'AiUsage',
    'dọn lượt dùng AI',
    `DELETE FROM "AiUsage" WHERE "createdAt" < '2026-12-08T02:00:00Z'`
  ],
  [
    'ScoringBatch',
    'dọn lô chấm cũ',
    `SELECT id FROM "ScoringBatch" WHERE "createdAt" < '2026-11-29T17:00:00Z' LIMIT 500`
  ],
  [
    'PushSubscription',
    'đăng ký push theo người dùng',
    `SELECT id FROM "PushSubscription" WHERE "userId" IN ('${ID}')`
  ],
  [
    'Appeal',
    'đề nghị mở của lớp',
    `SELECT id FROM "Appeal" WHERE "classId" = '${ID}' AND "status" = 'OPEN' ORDER BY "createdAt"`
  ],
  [
    'LeaveRequest',
    'đang ở ngoài, theo giờ về dự kiến',
    `SELECT id FROM "LeaveRequest" WHERE "outAt" IS NOT NULL AND "returnedAt" IS NULL ORDER BY "plannedReturnAt"`
  ],
  [
    'LeaveRequest',
    'đơn đã duyệt chưa ra trong ngày',
    `SELECT id FROM "LeaveRequest" WHERE "status" = 'APPROVED' AND "outAt" IS NULL AND "plannedOutAt" >= '2026-12-08T17:00:00Z' AND "plannedOutAt" < '2026-12-09T17:00:00Z'`
  ],
  [
    'LeaveRequest',
    'lưu giữ đơn cũ',
    `SELECT id FROM "LeaveRequest" WHERE "createdAt" < '2025-12-08T17:00:00Z' LIMIT 500`
  ]
]

describe('truy vấn nóng dùng được chỉ mục', () => {
  beforeAll(() => resetDb(prisma))
  afterAll(() => prisma.$disconnect())

  it.each(cases)('%s: %s', async (table, _label, sql) => {
    expect(await seqScans(prisma, sql)).not.toContain(table)
  })
})
