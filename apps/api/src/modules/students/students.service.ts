import type { Paged, RedFlagStudentDto, RedFlagTableQuery, StudentSearchQuery } from '@sotd/shared'
import type { PrismaClient } from '../../lib/prisma'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'

export type StudentService = {
  search(q: StudentSearchQuery): Promise<RedFlagStudentDto[]>
  setRedFlag(id: string, value: boolean): Promise<RedFlagStudentDto>
  listTable(q: RedFlagTableQuery): Promise<Paged<RedFlagStudentDto>>
  exportRows(q: Omit<RedFlagTableQuery, 'page' | 'pageSize'>): Promise<RedFlagStudentDto[]>
}

function tableWhere(q: { q?: string; classId?: string }) {
  const term = q.q?.trim()
  return {
    role: 'STUDENT' as const,
    status: 'ACTIVE' as const,
    deletedAt: null,
    isRedFlag: true,
    ...(q.classId ? { classId: q.classId } : {}),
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

const select = {
  id: true,
  fullName: true,
  email: true,
  classId: true,
  isRedFlag: true,
  class: { select: { name: true } }
} as const

type Row = {
  id: string
  fullName: string
  email: string
  classId: string | null
  isRedFlag: boolean
  class: { name: string } | null
}

const toDto = (u: Row): RedFlagStudentDto => ({
  id: u.id,
  fullName: u.fullName,
  email: u.email,
  classId: u.classId,
  className: u.class?.name ?? null,
  isRedFlag: u.isRedFlag
})

export function createStudentService(deps: { prisma: PrismaClient }): StudentService {
  const { prisma } = deps
  return {
    async search(q) {
      const term = q.q?.trim()
      const rows = await prisma.user.findMany({
        where: {
          role: 'STUDENT',
          status: 'ACTIVE',
          deletedAt: null,
          ...(q.redFlag === 'true' ? { isRedFlag: true } : {}),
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
      return { items: rows.map(toDto), total }
    },

    async exportRows(q) {
      const where = tableWhere(q)
      assertExportSize(await prisma.user.count({ where }))
      return (await prisma.user.findMany({ where, select, orderBy: [...ORDER] })).map(toDto)
    },

    async setRedFlag(id, value) {
      const res = await prisma.user.updateMany({
        where: { id, role: 'STUDENT', status: 'ACTIVE', deletedAt: null },
        data: { isRedFlag: value }
      })
      if (res.count === 0) throw new HttpError(404, 'not_found', 'Không tìm thấy học sinh')
      return toDto(await prisma.user.findUniqueOrThrow({ where: { id }, select }))
    }
  }
}
