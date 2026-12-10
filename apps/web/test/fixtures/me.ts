import { computeCapabilities } from '@sotd/shared'
import type { MeResponse } from '../../src/api/auth'

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object | null ? Partial<NonNullable<T[K]>> | null : T[K]
}

/** Mặc định: học sinh ACTIVE lớp 10A1. Capabilities tính lại từ user đã ghi đè. */
export function makeMe(overrides: DeepPartial<MeResponse> = {}): MeResponse {
  const user: MeResponse['user'] = {
    id: 'u1',
    email: 'an@truong.vn',
    fullName: 'Lò Văn An',
    role: 'STUDENT',
    status: 'ACTIVE',
    isRedFlag: false,
    isDisciplineTeacher: false,
    classId: 'c1',
    className: '10A1',
    autoScore: true,
    rejectCount: 0,
    lastRejectedAt: null,
    emailVerifiedAt: '2026-12-09T01:00:00Z',
    deletedAt: null,
    ...overrides.user
  }
  const homeroomClasses =
    (overrides.homeroomClasses as MeResponse['homeroomClasses'] | undefined) ?? []
  const department = (overrides.department as MeResponse['department'] | undefined) ?? null
  return {
    user,
    capabilities: {
      ...computeCapabilities({
        role: user.role,
        isRedFlag: user.isRedFlag,
        isDisciplineTeacher: user.isDisciplineTeacher,
        homeroomClassIds: homeroomClasses.map((c) => c.id),
        leadDepartmentId: null,
        monitorClassId: null
      }),
      ...overrides.capabilities
    },
    homeroomClasses,
    department
  }
}
