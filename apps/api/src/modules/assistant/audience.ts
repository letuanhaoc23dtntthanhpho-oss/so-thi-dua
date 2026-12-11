import { Role } from '@sotd/shared'
import type { Env } from '../../config/env'

export type AssistantAudience = Env['ASSISTANT_AUDIENCE']

type Viewer = { role: string; status: string; lockedAt: Date | null; deletedAt: Date | null }

/**
 * Điều khoản Gemini API yêu cầu người dùng từ 18 tuổi (D-123): mặc định (`staff`) chỉ cho người đã đăng nhập,
 * ACTIVE, không bị khóa/xóa và không phải học sinh. `all` = mọi người, kể cả khách.
 */
export function assistantAllowed(audience: AssistantAudience, user: Viewer | null | undefined) {
  if (audience === 'all') return true
  return (
    user != null &&
    user.status === 'ACTIVE' &&
    user.lockedAt === null &&
    user.deletedAt === null &&
    user.role !== Role.STUDENT
  )
}

/** Khóa giới hạn theo IP: IPv4 nguyên địa chỉ, IPv6 theo tiền tố /64 (một thuê bao có cả dải /64). */
export function ipLimitKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]!
  if (!ip.includes(':')) return ip
  const [head = '', tail] = ip.split('::')
  const h = head === '' ? [] : head.split(':')
  const t = tail === undefined || tail === '' ? [] : tail.split(':')
  const groups =
    tail === undefined
      ? h
      : [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
  const first4 = groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, ''))
  while (first4.length < 4) first4.push('0')
  return `${first4.join(':')}::/64`
}
