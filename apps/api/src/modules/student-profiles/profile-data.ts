import type { StudentProfileDto, StudentProfileInput } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'

export const nationalIdTaken = (): HttpError =>
  new HttpError(409, 'national_id_taken', 'Số CCCD đã được dùng cho học sinh khác')

/** Dữ liệu ghi vào bảng StudentProfile (không gồm userId). */
export function profileData(p: StudentProfileInput) {
  return {
    gender: p.gender,
    dateOfBirth: new Date(`${p.dateOfBirth}T00:00:00.000Z`),
    ethnicity: p.ethnicity,
    nationalId: p.nationalId,
    phone: p.phone ? p.phone : null,
    parentPhone: p.parentPhone
  }
}

export const profileUserArgs = {
  select: {
    id: true,
    fullName: true,
    email: true,
    class: { select: { name: true } },
    studentProfile: true
  }
} satisfies Prisma.UserDefaultArgs

export type ProfileUserRow = Prisma.UserGetPayload<typeof profileUserArgs>

/** `null` nếu học sinh chưa có hồ sơ. */
export function toProfileDto(u: ProfileUserRow): StudentProfileDto | null {
  const p = u.studentProfile
  if (!p) return null
  return {
    userId: u.id,
    fullName: u.fullName,
    email: u.email,
    className: u.class?.name ?? null,
    gender: p.gender,
    dateOfBirth: p.dateOfBirth.toISOString().slice(0, 10),
    ethnicity: p.ethnicity,
    nationalId: p.nationalId,
    phone: p.phone,
    parentPhone: p.parentPhone
  }
}
