import {
  GENDER_LABEL,
  dayKeyText,
  type StudentProfileDto,
  type StudentProfileInput
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { assertExportSize } from '../../lib/table'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import { nationalIdTaken, profileData, profileUserArgs, toProfileDto } from './profile-data'

export type StudentProfileService = ReturnType<typeof createStudentProfileService>

const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')

/** Quản lý cấp trường hoặc GVCN của lớp `classId`. */
function canSeeClass(actor: AuthUser, classId: string | null): boolean {
  const caps = capabilitiesOf(actor)
  if (!caps.viewStudentProfiles) return false
  if (caps.isAdmin) return true
  return classId !== null && actor.homeroomClassIds.includes(classId)
}

export type ExportProfileRow = {
  fullName: string
  email: string
  gender: string
  dateOfBirth: string
  ethnicity: string
  nationalId: string
  phone: string
  parentPhone: string
}

export function createStudentProfileService(deps: { prisma: PrismaClient }) {
  const { prisma } = deps

  /** HS (chưa xóa) kèm hồ sơ; không phải Quản lý và không phải GVCN lớp hiện tại ⇒ 403 (kể cả HS không tồn tại). */
  async function loadForActor(actor: AuthUser, studentId: string) {
    const u = await prisma.user.findFirst({
      where: { id: studentId, role: 'STUDENT', deletedAt: null },
      select: { ...profileUserArgs.select, classId: true }
    })
    if (!u) {
      if (capabilitiesOf(actor).isAdmin) {
        throw new HttpError(404, 'not_found', 'Không tìm thấy học sinh')
      }
      throw forbidden()
    }
    if (!canSeeClass(actor, u.classId)) throw forbidden()
    return u
  }

  return {
    async get(actor: AuthUser, studentId: string): Promise<StudentProfileDto | null> {
      return toProfileDto(await loadForActor(actor, studentId))
    },

    async put(
      actor: AuthUser,
      studentId: string,
      input: StudentProfileInput
    ): Promise<StudentProfileDto> {
      await loadForActor(actor, studentId)
      const data = profileData(input)
      const owner = await prisma.studentProfile.findUnique({
        where: { nationalId: data.nationalId },
        select: { userId: true }
      })
      if (owner && owner.userId !== studentId) throw nationalIdTaken()
      try {
        await prisma.studentProfile.upsert({
          where: { userId: studentId },
          create: { userId: studentId, ...data },
          update: data
        })
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw nationalIdTaken()
        }
        throw e
      }
      const u = await prisma.user.findUniqueOrThrow({
        where: { id: studentId },
        ...profileUserArgs
      })
      return toProfileDto(u)!
    },

    /** Hồ sơ của chính học sinh; chưa có ⇒ null. Không phải HS ⇒ 403. */
    async mine(actor: AuthUser): Promise<StudentProfileDto | null> {
      if (actor.role !== 'STUDENT') throw forbidden()
      const u = await prisma.user.findUniqueOrThrow({ where: { id: actor.id }, ...profileUserArgs })
      return toProfileDto(u)
    },

    /** Dữ liệu xuất Excel của một lớp (HS đang hoạt động, sắp theo tên). */
    async exportClass(
      actor: AuthUser,
      classId: string
    ): Promise<{ className: string; rows: ExportProfileRow[] }> {
      const cls = await prisma.class.findUnique({
        where: { id: classId },
        select: { id: true, name: true, deletedAt: true }
      })
      if (!cls || (cls.deletedAt !== null && !capabilitiesOf(actor).isAdmin)) {
        if (!capabilitiesOf(actor).isAdmin) throw forbidden()
        throw new HttpError(404, 'not_found', 'Không tìm thấy lớp')
      }
      if (!canSeeClass(actor, classId)) throw forbidden()
      const users = await prisma.user.findMany({
        where: { classId, role: 'STUDENT', status: 'ACTIVE', deletedAt: null },
        select: { fullName: true, email: true, studentProfile: true }
      })
      assertExportSize(users.length)
      users.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
      return {
        className: cls.name,
        rows: users.map((u) => ({
          fullName: u.fullName,
          email: u.email,
          gender: u.studentProfile ? GENDER_LABEL[u.studentProfile.gender] : '',
          dateOfBirth: u.studentProfile
            ? dayKeyText(u.studentProfile.dateOfBirth.toISOString().slice(0, 10))
            : '',
          ethnicity: u.studentProfile?.ethnicity ?? '',
          nationalId: u.studentProfile?.nationalId ?? '',
          phone: u.studentProfile?.phone ?? '',
          parentPhone: u.studentProfile?.parentPhone ?? ''
        }))
      }
    }
  }
}
