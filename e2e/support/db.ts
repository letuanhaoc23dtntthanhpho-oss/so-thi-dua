import pg from 'pg'
import { assertE2eDatabaseUrl, E2E_DATABASE_URL } from './env'

export async function withDb<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  assertE2eDatabaseUrl(E2E_DATABASE_URL)
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

export async function latestLeaveId(studentId: string): Promise<string> {
  return withDb(async (c) => {
    const r = await c.query<{ id: string }>(
      'SELECT id FROM "LeaveRequest" WHERE "studentId" = $1 ORDER BY "createdAt" DESC LIMIT 1',
      [studentId]
    )
    const id = r.rows[0]?.id
    if (!id) throw new Error(`Học sinh ${studentId} chưa có đơn ra ngoài`)
    return id
  })
}

const TIME_COLUMNS = [
  'plannedOutAt',
  'plannedReturnAt',
  'outAt',
  'returnedAt',
  'returnConfirmedAt',
  'decidedAt',
  'cancelledAt',
  'acknowledgedAt',
  'overdueNotifiedAt',
  'createdAt'
]

/** Lùi mọi mốc giờ khác null của một đơn (giữ nguyên thứ tự ⇒ CHECK vẫn đúng). */
export async function shiftLeaveBack(leaveId: string, ms: number): Promise<void> {
  const sets = TIME_COLUMNS.map(
    (c) => `"${c}" = "${c}" - make_interval(secs => $2::double precision)`
  ).join(', ')
  await withDb((c) =>
    c.query(`UPDATE "LeaveRequest" SET ${sets} WHERE id = $1`, [leaveId, ms / 1000])
  )
}
