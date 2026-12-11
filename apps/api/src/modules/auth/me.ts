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
    rejectCount: number
    lastRejectedAt: string | null
    emailVerifiedAt: string | null
    deletedAt: string | null
    hasPassword: boolean
    googleLinked: boolean
  }
  capabilities: Capabilities
  homeroomClasses: { id: string; name: string }[]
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
      rejectCount: user.rejectCount,
      lastRejectedAt: user.lastRejectedAt?.toISOString() ?? null,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      deletedAt: user.deletedAt?.toISOString() ?? null,
      hasPassword: user.hasPassword,
      googleLinked: user.googleLinked
    },
    capabilities: capabilitiesOf(user),
    homeroomClasses: user.homeroomClasses
  }
}
