import {
  foldVi,
  type DepartmentDto,
  type DepartmentSaveInput,
  type JobPositionDto,
  type JobPositionSaveInput,
  type Paged,
  type StaffEvalConfigDto,
  type StaffEvalSettingDto,
  type StaffMemberDto,
  type StaffMemberSaveInput,
  type WorkItemDto,
  type WorkItemSaveInput
} from '@sotd/shared'
import { Prisma, type Role } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { skipTake } from '../../lib/table'
import type { Notifier } from '../push/notifier'
import { recordOrgEvents } from './org-events'
import { applyMemberProfile, deptChangeText, type DeptChange } from './snapshots'

export type StaffEvalConfigService = ReturnType<typeof createStaffEvalConfigService>

type Tx = Prisma.TransactionClient

export type MemberQuery = {
  page: number
  pageSize: number
  q?: string | undefined
  departmentId?: string | undefined
  positionId?: string | undefined
  missing?: boolean | undefined
}

const notFound = (what: string) => new HttpError(404, 'not_found', `Không tìm thấy ${what}`)

/** Người dùng được xem là "đang hoạt động": ACTIVE, chưa xóa, không bị khóa. */
const personSelect = {
  id: true,
  fullName: true,
  role: true,
  status: true,
  deletedAt: true,
  lockedAt: true
} satisfies Prisma.UserSelect
type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>

const isLive = (u: PersonRow): boolean =>
  u.status === 'ACTIVE' && u.deletedAt === null && u.lockedAt === null

/** Trưởng tổ bị xóa mềm, khóa hoặc chuyển thành học sinh coi như không có trưởng. */
function leadOf(u: PersonRow | null): { id: string; fullName: string } | null {
  return u && isLive(u) && u.role !== 'STUDENT' && u.role !== 'ADMIN'
    ? { id: u.id, fullName: u.fullName }
    : null
}
function overseerOf(u: PersonRow | null): { id: string; fullName: string } | null {
  return u && isLive(u) && (u.role === 'VICE_PRINCIPAL' || u.role === 'PRINCIPAL')
    ? { id: u.id, fullName: u.fullName }
    : null
}

/** Khóa `key` của vị trí: bỏ dấu, chữ thường, nối bằng gạch ngang. */
export function slugifyPositionKey(name: string): string {
  return (
    foldVi(name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'vi-tri'
  )
}

const isUnique = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'

const SETTING_ID = 1

export type ConfigActor = { id: string; fullName: string; role: Role }

export function createStaffEvalConfigService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}) {
  const { prisma, clock, notifier } = deps

  const ordered = [{ sortOrder: 'asc' as const }, { name: 'asc' as const }]
  const liveMembers = { user: { deletedAt: null } }

  // ---------- Hạn ----------

  async function readSetting(db: PrismaClient | Tx = prisma): Promise<StaffEvalSettingDto> {
    const row = await db.staffEvalSetting.upsert({
      where: { id: SETTING_ID },
      create: { id: SETTING_ID },
      update: {}
    })
    return { assignDay: row.assignDay, selfDay: row.selfDay, teamDay: row.teamDay }
  }

  // ---------- Tổ ----------

  const departmentInclude = {
    lead: { select: personSelect },
    overseer: { select: personSelect },
    _count: { select: { members: { where: liveMembers } } }
  } satisfies Prisma.DepartmentInclude

  const toDepartmentDto = (
    d: Prisma.DepartmentGetPayload<{ include: typeof departmentInclude }>
  ): DepartmentDto => ({
    id: d.id,
    name: d.name,
    lead: leadOf(d.lead),
    overseer: overseerOf(d.overseer),
    memberCount: d._count.members
  })

  async function assertPeople(db: PrismaClient | Tx, input: DepartmentSaveInput): Promise<void> {
    if (input.leadId) {
      const u = await db.user.findUnique({ where: { id: input.leadId }, select: personSelect })
      if (!u || !leadOf(u)) {
        throw new HttpError(
          400,
          'invalid_lead',
          'Trưởng tổ phải là người đang hoạt động, không phải học sinh'
        )
      }
    }
    if (input.overseerId) {
      const u = await db.user.findUnique({ where: { id: input.overseerId }, select: personSelect })
      if (!u || !overseerOf(u)) {
        throw new HttpError(
          400,
          'invalid_overseer',
          'Phó hiệu trưởng phụ trách phải là Phó hiệu trưởng hoặc Hiệu trưởng đang hoạt động'
        )
      }
    }
  }

  /** Không ai tự đặt mình làm trưởng tổ / người phụ trách, trừ Hiệu trưởng. */
  function assertNotSelfAppointed(
    actor: ConfigActor,
    input: DepartmentSaveInput,
    before: { leadId: string | null; overseerId: string | null } | null
  ): void {
    if (actor.role === 'PRINCIPAL') return
    const selfLead = input.leadId === actor.id && before?.leadId !== actor.id
    const selfOverseer = input.overseerId === actor.id && before?.overseerId !== actor.id
    if (selfLead || selfOverseer) {
      throw new HttpError(
        403,
        'self_appointment',
        'Bạn không thể tự đặt mình làm trưởng tổ hoặc người phụ trách tổ'
      )
    }
  }

  /** Ghi nhật ký đổi trưởng tổ / người phụ trách và báo Hiệu trưởng (trừ người thao tác). */
  async function recordOrgChange(
    actor: ConfigActor,
    deptName: string,
    before: { lead: string | null; overseer: string | null },
    after: { lead: string | null; overseer: string | null }
  ): Promise<void> {
    const ids = [before.lead, before.overseer, after.lead, after.overseer].filter(
      (x): x is string => x !== null
    )
    const people = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, fullName: true }
        })
      : []
    const nameOf = (id: string | null, empty: string) =>
      id === null ? empty : (people.find((p) => p.id === id)?.fullName ?? empty)
    const d = { prisma, clock, notifier }
    if (before.lead !== after.lead)
      await recordOrgEvents(d, actor, 'lead', [
        `Tổ ${deptName}: trưởng tổ ${nameOf(before.lead, 'chưa có')} → ${nameOf(after.lead, 'bỏ trống')}`
      ])
    if (before.overseer !== after.overseer)
      await recordOrgEvents(d, actor, 'overseer', [
        `Tổ ${deptName}: người phụ trách ${nameOf(before.overseer, 'chưa có')} → ${nameOf(after.overseer, 'bỏ trống')}`
      ])
  }

  async function assertDepartmentName(
    db: PrismaClient | Tx,
    name: string,
    exceptId?: string
  ): Promise<void> {
    const dup = await db.department.findFirst({
      where: {
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {})
      },
      select: { id: true }
    })
    if (dup) throw new HttpError(409, 'department_name_taken', 'Tên tổ đã tồn tại')
  }

  async function loadDepartment(id: string): Promise<DepartmentDto> {
    const d = await prisma.department.findFirst({
      where: { id, deletedAt: null },
      include: departmentInclude
    })
    if (!d) throw notFound('tổ')
    return toDepartmentDto(d)
  }

  /** Khóa dòng để xóa/gán người không chạy song song (xóa lấy `update`, gán lấy `share`). */
  async function lockRow(
    tx: Tx,
    table: 'Department' | 'JobPosition',
    id: string,
    mode: 'update' | 'share'
  ): Promise<void> {
    if (table === 'Department') {
      if (mode === 'update') {
        await tx.$queryRaw`SELECT id FROM "Department" WHERE id = ${id}::uuid FOR UPDATE`
      } else {
        await tx.$queryRaw`SELECT id FROM "Department" WHERE id = ${id}::uuid FOR SHARE`
      }
    } else if (mode === 'update') {
      await tx.$queryRaw`SELECT id FROM "JobPosition" WHERE id = ${id}::uuid FOR UPDATE`
    } else {
      await tx.$queryRaw`SELECT id FROM "JobPosition" WHERE id = ${id}::uuid FOR SHARE`
    }
  }

  // ---------- Vị trí ----------

  const positionInclude = {
    _count: { select: { workItems: { where: { deletedAt: null } } } }
  } satisfies Prisma.JobPositionInclude

  const toPositionDto = (
    p: Prisma.JobPositionGetPayload<{ include: typeof positionInclude }>
  ): JobPositionDto => ({
    id: p.id,
    key: p.key,
    name: p.name,
    formula: p.formula,
    quotaGroup: p.quotaGroup,
    teamQuantities: p.teamQuantities,
    itemCount: p._count.workItems
  })

  async function uniquePositionKey(name: string): Promise<string> {
    const base = slugifyPositionKey(name)
    const taken = new Set(
      (
        await prisma.jobPosition.findMany({
          where: { key: { startsWith: base } },
          select: { key: true }
        })
      ).map((r) => r.key)
    )
    if (!taken.has(base)) return base
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
  }

  // ---------- Danh mục việc ----------

  const toWorkItemDto = (w: Prisma.WorkItemGetPayload<object>): WorkItemDto => ({
    id: w.id,
    positionId: w.positionId,
    section: w.section,
    name: w.name,
    description: w.description,
    unit: w.unit,
    annualQty: w.annualQty.toNumber(),
    complexity: w.complexity,
    coefficient: w.coefficient.toNumber(),
    note: w.note
  })

  async function assertLivePosition(db: PrismaClient | Tx, id: string): Promise<void> {
    const p = await db.jobPosition.findFirst({
      where: { id, deletedAt: null },
      select: { id: true }
    })
    if (!p) throw new HttpError(400, 'position_not_found', 'Vị trí việc làm không tồn tại')
  }

  // ---------- Nhân sự ----------

  const memberSelect = {
    id: true,
    fullName: true,
    email: true,
    role: true,
    staffProfile: {
      select: {
        departmentId: true,
        positionId: true,
        isContract: true,
        department: { select: { name: true, deletedAt: true } },
        position: { select: { name: true, deletedAt: true } }
      }
    }
  } satisfies Prisma.UserSelect

  const toMemberDto = (
    u: Prisma.UserGetPayload<{ select: typeof memberSelect }>
  ): StaffMemberDto => {
    const p = u.staffProfile
    const dept = p?.department && p.department.deletedAt === null ? p.department : null
    const pos = p?.position && p.position.deletedAt === null ? p.position : null
    return {
      userId: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role as Role,
      departmentId: dept ? p!.departmentId : null,
      departmentName: dept?.name ?? null,
      positionId: pos ? p!.positionId : null,
      positionName: pos?.name ?? null,
      isContract: p?.isContract ?? false
    }
  }

  /** Người được đánh giá: không phải học sinh, đang hoạt động, chưa xóa. */
  const memberBase: Prisma.UserWhereInput = {
    role: { not: 'STUDENT' },
    status: 'ACTIVE',
    deletedAt: null
  }

  return {
    // ----- Cấu hình chung -----

    async getConfig(): Promise<StaffEvalConfigDto> {
      const [departments, positions, setting] = await Promise.all([
        prisma.department.findMany({
          where: { deletedAt: null },
          include: departmentInclude,
          orderBy: ordered
        }),
        prisma.jobPosition.findMany({
          where: { deletedAt: null },
          include: positionInclude,
          orderBy: ordered
        }),
        readSetting()
      ])
      const changes = await prisma.staffEvalConfigEvent.findMany({
        orderBy: { at: 'desc' },
        take: 20
      })
      return {
        departments: departments.map(toDepartmentDto),
        positions: positions.map(toPositionDto),
        setting,
        changes: changes.map((c) => ({
          at: c.at.toISOString(),
          actorName: c.actorName,
          text: c.text
        }))
      }
    },

    async listPositions() {
      const rows = await prisma.jobPosition.findMany({
        where: { deletedAt: null },
        include: positionInclude,
        orderBy: ordered
      })
      return rows.map(toPositionDto)
    },

    async saveSetting(input: StaffEvalSettingDto): Promise<StaffEvalSettingDto> {
      const row = await prisma.staffEvalSetting.upsert({
        where: { id: SETTING_ID },
        create: { id: SETTING_ID, ...input },
        update: input
      })
      return { assignDay: row.assignDay, selfDay: row.selfDay, teamDay: row.teamDay }
    },

    // ----- Tổ -----

    async createDepartment(actor: ConfigActor, input: DepartmentSaveInput): Promise<DepartmentDto> {
      await assertPeople(prisma, input)
      assertNotSelfAppointed(actor, input, null)
      await assertDepartmentName(prisma, input.name)
      try {
        const last = await prisma.department.aggregate({
          where: { deletedAt: null },
          _max: { sortOrder: true }
        })
        const row = await prisma.department.create({
          data: { ...input, sortOrder: (last._max.sortOrder ?? 0) + 1 },
          select: { id: true }
        })
        await recordOrgChange(
          actor,
          input.name,
          { lead: null, overseer: null },
          { lead: input.leadId, overseer: input.overseerId }
        )
        return await loadDepartment(row.id)
      } catch (e) {
        if (isUnique(e)) throw new HttpError(409, 'department_name_taken', 'Tên tổ đã tồn tại')
        throw e
      }
    },

    async updateDepartment(
      actor: ConfigActor,
      id: string,
      input: DepartmentSaveInput
    ): Promise<DepartmentDto> {
      await loadDepartment(id)
      const old = await prisma.department.findFirst({
        where: { id, deletedAt: null },
        select: { leadId: true, overseerId: true }
      })
      await assertPeople(prisma, input)
      assertNotSelfAppointed(actor, input, old)
      await assertDepartmentName(prisma, input.name, id)
      try {
        const r = await prisma.department.updateMany({
          where: { id, deletedAt: null },
          data: input
        })
        if (r.count === 0) throw notFound('tổ')
        await recordOrgChange(
          actor,
          input.name,
          { lead: old?.leadId ?? null, overseer: old?.overseerId ?? null },
          { lead: input.leadId, overseer: input.overseerId }
        )
      } catch (e) {
        if (isUnique(e)) throw new HttpError(409, 'department_name_taken', 'Tên tổ đã tồn tại')
        throw e
      }
      return loadDepartment(id)
    },

    async deleteDepartment(id: string): Promise<void> {
      await prisma.$transaction(async (tx) => {
        await lockRow(tx, 'Department', id, 'update')
        const d = await tx.department.findFirst({ where: { id, deletedAt: null } })
        if (!d) throw notFound('tổ')
        const members = await tx.staffProfile.count({
          where: { departmentId: id, ...liveMembers }
        })
        if (members > 0) {
          throw new HttpError(
            409,
            'department_in_use',
            `Tổ còn ${members} người. Hãy chuyển họ sang tổ khác trước khi xóa.`,
            { memberCount: members }
          )
        }
        // Hồ sơ của tài khoản đã xóa mềm không được trỏ vào tổ đã xóa (khôi phục tài khoản sẽ không treo).
        await tx.staffProfile.updateMany({
          where: { departmentId: id },
          data: { departmentId: null }
        })
        await tx.department.update({ where: { id }, data: { deletedAt: clock.now() } })
      })
    },

    // ----- Vị trí -----

    async createPosition(input: JobPositionSaveInput): Promise<JobPositionDto> {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const last = await prisma.jobPosition.aggregate({
            where: { deletedAt: null },
            _max: { sortOrder: true }
          })
          const row = await prisma.jobPosition.create({
            data: {
              ...input,
              key: await uniquePositionKey(input.name),
              sortOrder: (last._max.sortOrder ?? 0) + 1
            },
            include: positionInclude
          })
          return toPositionDto(row)
        } catch (e) {
          if (!isUnique(e) || attempt === 4) throw e
        }
      }
      throw new Error('unreachable')
    },

    async updatePosition(id: string, input: JobPositionSaveInput): Promise<JobPositionDto> {
      const r = await prisma.jobPosition.updateMany({ where: { id, deletedAt: null }, data: input })
      if (r.count === 0) throw notFound('vị trí việc làm')
      const row = await prisma.jobPosition.findUniqueOrThrow({
        where: { id },
        include: positionInclude
      })
      return toPositionDto(row)
    },

    async deletePosition(id: string): Promise<void> {
      await prisma.$transaction(async (tx) => {
        await lockRow(tx, 'JobPosition', id, 'update')
        const p = await tx.jobPosition.findFirst({ where: { id, deletedAt: null } })
        if (!p) throw notFound('vị trí việc làm')
        const members = await tx.staffProfile.count({
          where: { positionId: id, ...liveMembers }
        })
        if (members > 0) {
          throw new HttpError(
            409,
            'position_in_use',
            `Vị trí còn ${members} người. Hãy chuyển họ sang vị trí khác trước khi xóa.`,
            { memberCount: members }
          )
        }
        const now = clock.now()
        await tx.staffProfile.updateMany({ where: { positionId: id }, data: { positionId: null } })
        await tx.workItem.updateMany({
          where: { positionId: id, deletedAt: null },
          data: { deletedAt: now }
        })
        await tx.jobPosition.update({ where: { id }, data: { deletedAt: now } })
      })
    },

    // ----- Danh mục việc -----

    async listWorkItems(positionId?: string): Promise<WorkItemDto[]> {
      const rows = await prisma.workItem.findMany({
        where: {
          deletedAt: null,
          position: { deletedAt: null },
          ...(positionId ? { positionId } : {})
        },
        orderBy: [{ position: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }]
      })
      return rows.map(toWorkItemDto)
    },

    async createWorkItem(input: WorkItemSaveInput): Promise<WorkItemDto> {
      await assertLivePosition(prisma, input.positionId)
      const last = await prisma.workItem.aggregate({
        where: { positionId: input.positionId, deletedAt: null },
        _max: { sortOrder: true }
      })
      const row = await prisma.workItem.create({
        data: { ...input, sortOrder: (last._max.sortOrder ?? 0) + 1 }
      })
      return toWorkItemDto(row)
    },

    async updateWorkItem(id: string, input: WorkItemSaveInput): Promise<WorkItemDto> {
      const cur = await prisma.workItem.findFirst({ where: { id, deletedAt: null } })
      if (!cur) throw notFound('đầu việc')
      if (input.positionId !== cur.positionId) await assertLivePosition(prisma, input.positionId)
      const moved = input.positionId !== cur.positionId
      const last = moved
        ? await prisma.workItem.aggregate({
            where: { positionId: input.positionId, deletedAt: null },
            _max: { sortOrder: true }
          })
        : null
      const r = await prisma.workItem.updateMany({
        where: { id, deletedAt: null },
        data: { ...input, ...(last ? { sortOrder: (last._max.sortOrder ?? 0) + 1 } : {}) }
      })
      if (r.count === 0) throw notFound('đầu việc')
      return toWorkItemDto(await prisma.workItem.findUniqueOrThrow({ where: { id } }))
    },

    async deleteWorkItem(id: string): Promise<void> {
      const r = await prisma.workItem.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: clock.now() }
      })
      if (r.count === 0) throw notFound('đầu việc')
    },

    // ----- Nhân sự -----

    async listMembers(q: MemberQuery): Promise<Paged<StaffMemberDto>> {
      const and: Prisma.UserWhereInput[] = [memberBase]
      const term = q.q?.trim()
      if (term) {
        and.push({
          OR: [
            { fullName: { contains: term, mode: 'insensitive' } },
            { email: { contains: term, mode: 'insensitive' } }
          ]
        })
      }
      if (q.departmentId) and.push({ staffProfile: { departmentId: q.departmentId } })
      if (q.positionId) and.push({ staffProfile: { positionId: q.positionId } })
      if (q.missing) {
        and.push({
          OR: [
            { staffProfile: null },
            { staffProfile: { departmentId: null } },
            { staffProfile: { positionId: null } }
          ]
        })
      }
      const where: Prisma.UserWhereInput = { AND: and }
      const [total, rows] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({
          where,
          select: memberSelect,
          orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
          ...skipTake(q)
        })
      ])
      return { total, items: rows.map(toMemberDto) }
    },

    async saveMember(
      actor: ConfigActor,
      userId: string,
      input: StaffMemberSaveInput
    ): Promise<StaffMemberDto> {
      let change: DeptChange | null = null
      await prisma.$transaction(async (tx) => {
        const u = await tx.user.findUnique({ where: { id: userId }, select: { id: true } })
        if (!u) throw notFound('người dùng')
        const ok = await tx.user.findFirst({
          where: { id: userId, ...memberBase },
          select: { id: true }
        })
        if (!ok) {
          throw new HttpError(
            400,
            'invalid_member',
            'Chỉ gán tổ và vị trí cho người đang hoạt động, không phải học sinh'
          )
        }
        if (input.departmentId) {
          await lockRow(tx, 'Department', input.departmentId, 'share')
          const d = await tx.department.findFirst({
            where: { id: input.departmentId, deletedAt: null },
            select: { id: true }
          })
          if (!d) throw new HttpError(400, 'department_not_found', 'Tổ không tồn tại')
        }
        if (input.positionId) {
          await lockRow(tx, 'JobPosition', input.positionId, 'share')
          await assertLivePosition(tx, input.positionId)
        }
        change = await applyMemberProfile(tx, userId, input, clock.now())
      })
      if (change) {
        await recordOrgEvents({ prisma, clock, notifier }, actor, 'member', [
          deptChangeText(change)
        ])
      }
      const row = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: memberSelect
      })
      return toMemberDto(row)
    }
  }
}
