import type {
  DepartmentDetailDto,
  DepartmentMemberDto,
  DepartmentMembersExportQuery,
  DepartmentMembersQuery,
  DepartmentListQuery,
  DepartmentRowDto,
  DepartmentSummaryDto,
  TeacherDto,
  TeacherSearchQuery
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'

const nameTaken = () => new HttpError(409, 'name_taken', 'Tên Tổ đã tồn tại')
const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy Tổ')
const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')

function isUniqueViolation(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return true
  const msg = e instanceof Error ? e.message : ''
  return /unique|duplicate key/i.test(msg)
}

export type DepartmentService = ReturnType<typeof createDepartmentService>

export function createDepartmentService(deps: { prisma: PrismaClient }) {
  const { prisma } = deps

  async function assertNameFree(name: string, exceptId?: string): Promise<void> {
    const dup = await prisma.department.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {})
      },
      select: { id: true }
    })
    if (dup) throw nameTaken()
  }

  const memberOrder = [{ fullName: 'asc' as const }, { id: 'asc' as const }]
  const memberSelect = { id: true, fullName: true, email: true } as const
  async function mineMembersScope(actor: AuthUser, q: DepartmentMembersExportQuery) {
    if (!actor.leadDepartmentId) throw forbidden()
    const dept = await prisma.department.findUnique({
      where: { id: actor.leadDepartmentId },
      select: { id: true, leaderId: true }
    })
    if (!dept) throw notFound()
    const term = q.q?.trim()
    const where: Prisma.UserWhereInput = {
      departmentId: dept.id,
      deletedAt: null,
      ...(term
        ? {
            OR: [
              { fullName: { contains: term, mode: 'insensitive' as const } },
              { email: { contains: term, mode: 'insensitive' as const } }
            ]
          }
        : {})
    }
    return { where, leaderId: dept.leaderId, departmentId: dept.id }
  }

  async function detail(id: string): Promise<DepartmentDetailDto> {
    const d = await prisma.department.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        leaderId: true,
        members: {
          where: { deletedAt: null },
          select: { id: true, fullName: true, email: true }
        }
      }
    })
    if (!d) throw notFound()
    const members = d.members
      .map((m) => ({ ...m, isLeader: m.id === d.leaderId }))
      .sort(
        (a, b) =>
          Number(b.isLeader) - Number(a.isLeader) || a.fullName.localeCompare(b.fullName, 'vi')
      )
    return { id: d.id, name: d.name, leaderId: d.leaderId, members }
  }

  function assertScope(actor: AuthUser, deptId: string): void {
    if (capabilitiesOf(actor).manageOrg) return
    if (actor.leadDepartmentId !== deptId) throw forbidden()
  }

  const rowSelect = {
    id: true,
    name: true,
    leader: { select: { fullName: true } },
    _count: { select: { members: { where: { deletedAt: null } } } }
  } as const
  const toRow = (r: {
    id: string
    name: string
    leader: { fullName: string } | null
    _count: { members: number }
  }): DepartmentRowDto => ({
    id: r.id,
    name: r.name,
    leaderName: r.leader?.fullName ?? null,
    memberCount: r._count.members
  })
  const nameWhere = (term?: string) =>
    term?.trim() ? { name: { contains: term.trim(), mode: 'insensitive' as const } } : {}

  return {
    async list(): Promise<DepartmentSummaryDto[]> {
      const rows = await prisma.department.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          leader: { select: { id: true, fullName: true } },
          _count: { select: { members: { where: { deletedAt: null } } } }
        }
      })
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        leader: r.leader,
        memberCount: r._count.members
      }))
    },

    async listPaged(q: DepartmentListQuery): Promise<{ items: DepartmentRowDto[]; total: number }> {
      const where = nameWhere(q.q)
      const [total, rows] = await Promise.all([
        prisma.department.count({ where }),
        prisma.department.findMany({
          where,
          orderBy: { name: 'asc' },
          ...skipTake(q),
          select: rowSelect
        })
      ])
      return { items: rows.map(toRow), total }
    },

    /** Mọi dòng khớp bộ lọc (cho xuất Excel); `total` để chặn quá cỡ trước khi đọc. */
    async listAll(q: Pick<DepartmentListQuery, 'q'>): Promise<DepartmentRowDto[]> {
      const rows = await prisma.department.findMany({
        where: nameWhere(q.q),
        orderBy: { name: 'asc' },
        select: rowSelect
      })
      return rows.map(toRow)
    },

    async count(q: Pick<DepartmentListQuery, 'q'>): Promise<number> {
      return prisma.department.count({ where: nameWhere(q.q) })
    },

    get: detail,

    /** Thành viên Tổ của tôi (bảng, D-84): lọc tên/email, phân trang. */
    async mineMembers(
      actor: AuthUser,
      q: DepartmentMembersQuery
    ): Promise<{ items: DepartmentMemberDto[]; total: number; departmentId: string }> {
      const { where, leaderId, departmentId } = await mineMembersScope(actor, q)
      const [total, rows] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({ where, orderBy: memberOrder, ...skipTake(q), select: memberSelect })
      ])
      return {
        total,
        departmentId,
        items: rows.map((m) => ({ ...m, isLeader: m.id === leaderId }))
      }
    },

    /** Mọi thành viên khớp bộ lọc (xuất Excel, D-87). */
    async mineMembersAll(
      actor: AuthUser,
      q: DepartmentMembersExportQuery
    ): Promise<DepartmentMemberDto[]> {
      const { where, leaderId } = await mineMembersScope(actor, q)
      assertExportSize(await prisma.user.count({ where }))
      const rows = await prisma.user.findMany({ where, orderBy: memberOrder, select: memberSelect })
      return rows.map((m) => ({ ...m, isLeader: m.id === leaderId }))
    },

    async mine(actor: AuthUser): Promise<DepartmentDetailDto> {
      if (!actor.leadDepartmentId) throw forbidden()
      return detail(actor.leadDepartmentId)
    },

    async create(input: { name: string }): Promise<DepartmentDetailDto> {
      await assertNameFree(input.name)
      try {
        const d = await prisma.department.create({ data: { name: input.name } })
        return detail(d.id)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async update(id: string, input: { name: string }): Promise<DepartmentDetailDto> {
      if (!(await prisma.department.findUnique({ where: { id }, select: { id: true } })))
        throw notFound()
      await assertNameFree(input.name, id)
      try {
        await prisma.department.update({ where: { id }, data: { name: input.name } })
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
      return detail(id)
    },

    async remove(id: string): Promise<void> {
      try {
        await prisma.department.delete({ where: { id } })
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025')
          throw notFound()
        throw e
      }
    },

    async addMember(actor: AuthUser, deptId: string, userId: string): Promise<void> {
      assertScope(actor, deptId)
      const isAdmin = capabilitiesOf(actor).manageOrg
      await prisma.$transaction(async (tx) => {
        const dept = await tx.department.findUnique({ where: { id: deptId }, select: { id: true } })
        if (!dept) throw notFound()
        const u = await tx.user.findUnique({
          where: { id: userId },
          select: {
            role: true,
            status: true,
            deletedAt: true,
            departmentId: true,
            department: { select: { name: true, leaderId: true } }
          }
        })
        if (!u || u.role !== 'TEACHER' || u.status !== 'ACTIVE' || u.deletedAt !== null) {
          throw new HttpError(400, 'invalid_member', 'Chỉ thêm được giáo viên đang hoạt động')
        }
        if (u.departmentId === deptId)
          throw new HttpError(409, 'already_member', 'Giáo viên đã ở trong Tổ này')
        if (u.departmentId && !isAdmin) {
          throw new HttpError(
            409,
            'teacher_in_other_department',
            `Giáo viên đang thuộc ${u.department!.name}`,
            { departmentName: u.department!.name }
          )
        }
        if (u.departmentId && u.department!.leaderId === userId) {
          await tx.department.update({ where: { id: u.departmentId }, data: { leaderId: null } })
        }
        await tx.user.update({ where: { id: userId }, data: { departmentId: deptId } })
      })
    },

    async removeMember(actor: AuthUser, deptId: string, userId: string): Promise<void> {
      assertScope(actor, deptId)
      const dept = await prisma.department.findUnique({
        where: { id: deptId },
        select: { leaderId: true }
      })
      if (!dept) throw notFound()
      if (dept.leaderId === userId) {
        throw new HttpError(
          400,
          'cannot_remove_leader',
          'Không thể bỏ Tổ trưởng; hãy đổi Tổ trưởng trước'
        )
      }
      const r = await prisma.user.updateMany({
        where: { id: userId, departmentId: deptId },
        data: { departmentId: null }
      })
      if (r.count === 0) throw new HttpError(404, 'not_found', 'Giáo viên không thuộc Tổ này')
    },

    async setLeader(deptId: string, userId: string | null): Promise<DepartmentDetailDto> {
      await prisma.$transaction(async (tx) => {
        if (!(await tx.department.findUnique({ where: { id: deptId }, select: { id: true } })))
          throw notFound()
        if (userId !== null) {
          const m = await tx.user.findFirst({
            where: { id: userId, departmentId: deptId, deletedAt: null, role: 'TEACHER' },
            select: { id: true }
          })
          if (!m)
            throw new HttpError(400, 'leader_not_member', 'Tổ trưởng phải là thành viên của Tổ')
        }
        await tx.department.update({ where: { id: deptId }, data: { leaderId: userId } })
      })
      return detail(deptId)
    },

    async listTeachers(q: TeacherSearchQuery): Promise<TeacherDto[]> {
      const term = q.q?.trim()
      const rows = await prisma.user.findMany({
        where: {
          role: 'TEACHER',
          status: 'ACTIVE',
          deletedAt: null,
          ...(q.department === 'none'
            ? { departmentId: null }
            : q.department
              ? { departmentId: q.department }
              : {}),
          ...(term
            ? {
                OR: [
                  { fullName: { contains: term, mode: 'insensitive' as const } },
                  { email: { contains: term, mode: 'insensitive' as const } }
                ]
              }
            : {})
        },
        orderBy: { fullName: 'asc' },
        take: 200,
        select: {
          id: true,
          fullName: true,
          email: true,
          department: { select: { id: true, name: true } }
        }
      })
      return rows
    }
  }
}
