import type {
  DisciplineTeacherDto,
  DisciplineTeacherRowDto,
  DisciplineTeacherSearchQuery,
  DisciplineTeacherTableQuery,
  Paged
} from '@sotd/shared'
import type { PrismaClient } from '../../lib/prisma'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'

export type DisciplineTeacherService = {
  search(q: DisciplineTeacherSearchQuery): Promise<DisciplineTeacherDto[]>
  setFlag(id: string, value: boolean): Promise<DisciplineTeacherDto>
  listTable(q: DisciplineTeacherTableQuery): Promise<Paged<DisciplineTeacherRowDto>>
  exportRows(
    q: Omit<DisciplineTeacherTableQuery, 'page' | 'pageSize'>
  ): Promise<DisciplineTeacherRowDto[]>
}

function tableWhere(q: { q?: string; departmentId?: string }) {
  const term = q.q?.trim()
  return {
    role: 'TEACHER' as const,
    status: 'ACTIVE' as const,
    deletedAt: null,
    isDisciplineTeacher: true,
    ...(q.departmentId ? { departmentId: q.departmentId } : {}),
    ...(term
      ? {
          OR: [
            { fullName: { contains: term, mode: 'insensitive' as const } },
            { email: { contains: term, mode: 'insensitive' as const } }
          ]
        }
      : {})
  }
}

const ORDER = [{ fullName: 'asc' }, { id: 'asc' }] as const

const toRow = (u: Row): DisciplineTeacherRowDto => ({
  id: u.id,
  fullName: u.fullName,
  email: u.email,
  departmentName: u.department?.name ?? null
})

const select = {
  id: true,
  role: true,
  status: true,
  deletedAt: true,
  fullName: true,
  email: true,
  isDisciplineTeacher: true,
  department: { select: { id: true, name: true } }
} as const

type Row = {
  id: string
  fullName: string
  email: string
  isDisciplineTeacher: boolean
  department: { id: string; name: string } | null
}

const toDto = (u: Row): DisciplineTeacherDto => ({
  id: u.id,
  fullName: u.fullName,
  email: u.email,
  department: u.department,
  isDisciplineTeacher: u.isDisciplineTeacher
})

const NOT_ACTIVE_TEACHER =
  'Chỉ giáo viên đang hoạt động mới được đặt làm Giáo viên phụ trách nề nếp'

export function createDisciplineTeacherService(deps: {
  prisma: PrismaClient
}): DisciplineTeacherService {
  const { prisma } = deps
  return {
    async search(q) {
      const term = q.q?.trim()
      const rows = await prisma.user.findMany({
        where: {
          role: 'TEACHER',
          status: 'ACTIVE',
          deletedAt: null,
          ...(q.flagged === 'true' ? { isDisciplineTeacher: true } : {}),
          ...(term
            ? {
                OR: [
                  { fullName: { contains: term, mode: 'insensitive' } },
                  { email: { contains: term, mode: 'insensitive' } }
                ]
              }
            : {})
        },
        select,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        take: 50
      })
      return rows.map(toDto)
    },

    async listTable(q) {
      const where = tableWhere(q)
      const [rows, total] = await Promise.all([
        prisma.user.findMany({ where, select, orderBy: [...ORDER], ...skipTake(q) }),
        prisma.user.count({ where })
      ])
      return { items: rows.map(toRow), total }
    },

    async exportRows(q) {
      const where = tableWhere(q)
      assertExportSize(await prisma.user.count({ where }))
      return (await prisma.user.findMany({ where, select, orderBy: [...ORDER] })).map(toRow)
    },

    async setFlag(id, value) {
      const user = await prisma.user.findUnique({ where: { id }, select })
      if (!user) throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
      if (user.role !== 'TEACHER' || user.status !== 'ACTIVE' || user.deletedAt !== null) {
        throw new HttpError(400, 'not_active_teacher', NOT_ACTIVE_TEACHER)
      }
      const res = await prisma.user.updateMany({
        where: { id, role: 'TEACHER', status: 'ACTIVE', deletedAt: null },
        data: { isDisciplineTeacher: value }
      })
      if (res.count === 0) throw new HttpError(400, 'not_active_teacher', NOT_ACTIVE_TEACHER)
      return toDto(await prisma.user.findUniqueOrThrow({ where: { id }, select }))
    }
  }
}
