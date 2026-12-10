import type { Capabilities } from '@sotd/shared'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from './auth-user'

export type MeResponse = {
  user: {
    id: string
    email: string
    fullName: string
    role: AuthUser['role']
    status: AuthUser['status']
    isRedFlag: boolean
    isDisciplineTeacher: boolean
    classId: string | null
    className: string | null
    autoScore: boolean
    rejectCount: number
    lastRejectedAt: string | null
    emailVerifiedAt: string | null
    deletedAt: string | null
  }
  capabilities: Capabilities
  homeroomClasses: { id: string; name: string }[]
  department: { id: string; name: string } | null
}

export function toMe(user: AuthUser): MeResponse {
  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      isRedFlag: user.isRedFlag,
      isDisciplineTeacher: user.isDisciplineTeacher,
      classId: user.classId,
      className: user.className,
      autoScore: user.autoScore,
      rejectCount: user.rejectCount,
      lastRejectedAt: user.lastRejectedAt?.toISOString() ?? null,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      deletedAt: user.deletedAt?.toISOString() ?? null
    },
    capabilities: capabilitiesOf(user),
    homeroomClasses: user.homeroomClasses,
    department: user.department
  }
}
