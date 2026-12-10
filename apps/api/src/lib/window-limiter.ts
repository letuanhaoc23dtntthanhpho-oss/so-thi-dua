import type { Clock } from './clock'
import { HttpError } from './http-error'

export type WindowLimit = { max: number; windowMs: number }

/**
 * Bộ đếm cửa sổ cố định trong bộ nhớ (một tiến trình). Dùng cho giới hạn thứ hai trên cùng một route
 * (`@fastify/rate-limit` chỉ cho một cấu hình mỗi route) và cho trần theo ngày.
 */
export function createWindowLimiter(clock: Clock) {
  const buckets = new Map<string, { count: number; resetAt: number }>()
  return {
    /** Ném 429 `rate_limited` nếu đã chạm trần; không tăng bộ đếm. */
    check(key: string, limit: WindowLimit): void {
      const now = clock.now().getTime()
      const b = buckets.get(key)
      if (b && b.resetAt > now && b.count >= limit.max) {
        throw new HttpError(429, 'rate_limited', 'Quá nhiều yêu cầu, vui lòng thử lại sau', {
          retryAfterSec: Math.ceil((b.resetAt - now) / 1000)
        })
      }
    },
    /** Tăng bộ đếm một lượt (không kiểm trần). */
    add(key: string, limit: WindowLimit): void {
      const now = clock.now().getTime()
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
      }
      let b = buckets.get(key)
      if (!b || b.resetAt <= now) {
        b = { count: 0, resetAt: now + limit.windowMs }
        buckets.set(key, b)
      }
      b.count += 1
    },
    /** Kiểm trần rồi tính một lượt. */
    hit(key: string, limit: WindowLimit): void {
      this.check(key, limit)
      this.add(key, limit)
    }
  }
}
