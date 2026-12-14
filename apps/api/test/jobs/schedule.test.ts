import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startJobs } from '../../src/jobs'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'

describe('startJobs', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  it('đăng ký job appeal-overdue mỗi giờ và retention 00:30 VN, dừng được', async () => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const s = startJobs({
      prisma: ctx.prisma,
      clock: ctx.clock,
      storage: ctx.storage,
      notifier: { notify: vi.fn() },
      logger
    })
    expect(s.jobs.map((j) => j.getPattern())).toEqual([
      '0 * * * *',
      '30 0 * * *',
      '*/5 * * * *',
      '0 7 * * *'
    ])
    expect(s.jobs[0]!.nextRun(new Date('2026-12-09T02:10:00Z'))?.toISOString()).toBe(
      '2026-12-09T03:00:00.000Z'
    )
    expect(s.jobs[1]!.nextRun(new Date('2026-12-09T02:00:00Z'))?.toISOString()).toBe(
      '2026-12-09T17:30:00.000Z'
    )
    expect(s.jobs[1]!.nextRun(new Date('2026-12-09T17:30:00Z'))?.toISOString()).toBe(
      '2026-12-10T17:30:00.000Z'
    )
    expect(s.jobs[2]!.nextRun(new Date('2026-12-09T02:01:00Z'))?.toISOString()).toBe(
      '2026-12-09T02:05:00.000Z'
    )
    expect(s.jobs[3]!.nextRun(new Date('2026-12-09T00:30:00Z'))?.toISOString()).toBe(
      '2026-12-10T00:00:00.000Z'
    )
    await s.jobs[1]!.trigger()
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ results: expect.objectContaining({ evaluations: 0 }) }),
      'Dọn dữ liệu cũ xong'
    )
    s.stop()
    expect(s.jobs.every((j) => j.isStopped())).toBe(true)
  })

  it('thêm job attachment-previews mỗi 2 phút CHỈ khi bật chuyển đổi; job gọi drain()', async () => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const base = {
      prisma: ctx.prisma,
      clock: ctx.clock,
      storage: ctx.storage,
      notifier: { notify: vi.fn() },
      logger
    }
    const off = startJobs({ ...base, previews: { ...stubPreviews(), enabled: false } })
    expect(off.jobs).toHaveLength(4)
    off.stop()

    const previews = stubPreviews()
    const on = startJobs({ ...base, previews })
    expect(on.jobs.map((j) => j.getPattern())).toEqual([
      '0 * * * *',
      '30 0 * * *',
      '*/5 * * * *',
      '0 7 * * *',
      '*/2 * * * *'
    ])
    const j = on.jobs[4]!
    expect(j.name).toBe('attachment-previews')
    expect(j.nextRun(new Date('2026-12-09T02:01:00Z'))?.toISOString()).toBe(
      '2026-12-09T02:02:00.000Z'
    )
    await j.trigger()
    expect(previews.drain).toHaveBeenCalledTimes(1)
    on.stop()
  })
})

function stubPreviews() {
  return {
    enabled: true,
    kick: vi.fn(),
    drain: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined)
  }
}
