import type {
  CategoryCreateInput,
  CategoryListQuery,
  CategoryPatchInput,
  Paged,
  ScoringCategoryDto,
  ScoringTargetRowDto,
  TargetCreateInput,
  TargetListQuery,
  TargetPatchInput
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { sortByNameNumeric } from '../../lib/sort'
import { assertExportSize, skipTake } from '../../lib/table'

const nameTaken = () => new HttpError(409, 'name_taken', 'Tên đã tồn tại')

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: { code?: string } } | null
  return (
    err?.code === 'P2002' ||
    err?.cause?.code === '23505' ||
    /duplicate key|unique constraint/i.test(err?.message ?? '')
  )
}

const categoryArgs = {
  include: {
    _count: {
      select: {
        targets: { where: { deletedAt: null } },
        criteria: { where: { deletedAt: null } }
      }
    }
  }
} satisfies Prisma.ScoringCategoryDefaultArgs
type CategoryRow = Prisma.ScoringCategoryGetPayload<typeof categoryArgs>

export function toCategoryDto(c: CategoryRow): ScoringCategoryDto {
  return {
    id: c.id,
    name: c.name,
    targetKind: c.targetKind,
    sortOrder: c.sortOrder,
    targetCount: c._count.targets,
    criterionCount: c._count.criteria
  }
}

const targetInclude = { class: { select: { name: true, deletedAt: true } } } as const
type TargetRow = Prisma.ScoringTargetGetPayload<{ include: typeof targetInclude }>

export function toTargetRowDto(t: TargetRow): ScoringTargetRowDto {
  return {
    id: t.id,
    categoryId: t.categoryId,
    name: t.name,
    classId: t.class && t.class.deletedAt === null ? t.classId : null,
    className: t.class && t.class.deletedAt === null ? t.class.name : null,
    scoringEnabled: t.scoringEnabled
  }
}

export type ScoringConfigService = ReturnType<typeof createScoringConfigService>

export function createScoringConfigService(deps: { prisma: PrismaClient }) {
  const { prisma } = deps
  const catOrder = [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] as const

  async function loadCategory(id: string) {
    const c = await prisma.scoringCategory.findFirst({ where: { id, deletedAt: null } })
    if (!c) throw new HttpError(404, 'not_found', 'Không tìm thấy nội dung chấm')
    return c
  }

  async function assertCategoryNameFree(name: string, exceptId?: string) {
    const dup = await prisma.scoringCategory.findFirst({
      where: {
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {})
      },
      select: { id: true }
    })
    if (dup) throw nameTaken()
  }

  async function assertClassUsable(classId: string | null | undefined): Promise<void> {
    if (!classId) return
    const c = await prisma.class.findFirst({
      where: { id: classId, deletedAt: null },
      select: { id: true }
    })
    if (!c) throw new HttpError(400, 'class_not_found', 'Lớp không tồn tại hoặc đã bị xóa')
  }

  async function assertCustomCategory(categoryId: string) {
    const c = await loadCategory(categoryId)
    if (c.targetKind !== 'CUSTOM') {
      throw new HttpError(
        400,
        'category_is_class',
        'Nội dung chấm theo lớp không có danh sách đối tượng riêng'
      )
    }
    return c
  }

  const targetWhere = (q: {
    categoryId: string
    q?: string
    classId?: string
    scoring?: 'true' | 'false'
  }): Prisma.ScoringTargetWhereInput => {
    const term = q.q?.trim()
    return {
      categoryId: q.categoryId,
      deletedAt: null,
      ...(term ? { name: { contains: term, mode: 'insensitive' as const } } : {}),
      ...(q.classId ? { classId: q.classId } : {}),
      ...(q.scoring ? { scoringEnabled: q.scoring === 'true' } : {})
    }
  }

  return {
    // ---- Nội dung chấm ----
    async listCategories(): Promise<ScoringCategoryDto[]> {
      const rows = await prisma.scoringCategory.findMany({
        where: { deletedAt: null },
        ...categoryArgs,
        orderBy: [...catOrder]
      })
      return rows.map(toCategoryDto)
    },

    async listCategoriesTable(
      q: Omit<CategoryListQuery, 'page' | 'pageSize'> & {
        page?: number
        pageSize?: number
      }
    ): Promise<Paged<ScoringCategoryDto>> {
      const term = q.q?.trim()
      const where: Prisma.ScoringCategoryWhereInput = {
        deletedAt: null,
        ...(term ? { name: { contains: term, mode: 'insensitive' } } : {})
      }
      const paging =
        q.page !== undefined && q.pageSize !== undefined
          ? skipTake({ page: q.page, pageSize: q.pageSize })
          : undefined
      if (!paging) assertExportSize(await prisma.scoringCategory.count({ where }))
      const [rows, total] = await Promise.all([
        prisma.scoringCategory.findMany({
          where,
          ...categoryArgs,
          orderBy: [...catOrder],
          ...paging
        }),
        prisma.scoringCategory.count({ where })
      ])
      return { items: rows.map(toCategoryDto), total }
    },

    async createCategory(input: CategoryCreateInput): Promise<ScoringCategoryDto> {
      await assertCategoryNameFree(input.name)
      try {
        let sortOrder = input.sortOrder
        if (sortOrder === undefined) {
          const max = await prisma.scoringCategory.aggregate({ _max: { sortOrder: true } })
          sortOrder = (max._max.sortOrder ?? -1) + 1
        }
        const row = await prisma.scoringCategory.create({
          data: { name: input.name, targetKind: input.targetKind, sortOrder },
          ...categoryArgs
        })
        return toCategoryDto(row)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async updateCategory(id: string, input: CategoryPatchInput): Promise<ScoringCategoryDto> {
      const cur = await loadCategory(id)
      if (input.name !== undefined) await assertCategoryNameFree(input.name, id)
      if (input.targetKind !== undefined && input.targetKind !== cur.targetKind) {
        const used = await prisma.evaluation.count({ where: { categoryId: id } })
        if (used > 0) {
          throw new HttpError(
            409,
            'category_in_use',
            'Nội dung này đã có phiếu chấm, không đổi được kiểu đối tượng'
          )
        }
      }
      try {
        const row = await prisma.scoringCategory.update({
          where: { id },
          data: input,
          ...categoryArgs
        })
        return toCategoryDto(row)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    /** Đã có phiếu ⇒ xóa mềm; chưa có ⇒ xóa thật (kéo theo đối tượng, tiêu chí). */
    async removeCategory(id: string, now: Date): Promise<void> {
      await loadCategory(id)
      const used = await prisma.evaluation.count({ where: { categoryId: id } })
      if (used > 0) {
        await prisma.scoringCategory.update({ where: { id }, data: { deletedAt: now } })
      } else {
        await prisma.scoringCategory.delete({ where: { id } })
      }
    },

    // ---- Đối tượng (danh sách riêng) ----
    async listTargetsTable(
      q: Omit<TargetListQuery, 'page' | 'pageSize'> & { page?: number; pageSize?: number }
    ): Promise<Paged<ScoringTargetRowDto>> {
      await assertCustomCategory(q.categoryId)
      const where = targetWhere(q)
      const rows = await prisma.scoringTarget.findMany({ where, include: targetInclude })
      const all = sortByNameNumeric(rows).map(toTargetRowDto)
      if (q.page === undefined || q.pageSize === undefined) {
        assertExportSize(all.length)
        return { items: all, total: all.length }
      }
      const { skip, take } = skipTake({ page: q.page, pageSize: q.pageSize })
      return { items: all.slice(skip, skip + take), total: all.length }
    },

    async createTarget(input: TargetCreateInput): Promise<ScoringTargetRowDto> {
      await assertCustomCategory(input.categoryId)
      await assertClassUsable(input.classId)
      const dup = await prisma.scoringTarget.findFirst({
        where: {
          categoryId: input.categoryId,
          deletedAt: null,
          name: { equals: input.name, mode: 'insensitive' }
        },
        select: { id: true }
      })
      if (dup) throw nameTaken()
      try {
        const row = await prisma.scoringTarget.create({
          data: {
            categoryId: input.categoryId,
            name: input.name,
            classId: input.classId,
            scoringEnabled: input.scoringEnabled
          },
          include: targetInclude
        })
        return toTargetRowDto(row)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async updateTarget(id: string, input: TargetPatchInput): Promise<ScoringTargetRowDto> {
      const cur = await prisma.scoringTarget.findFirst({
        where: { id, deletedAt: null, category: { deletedAt: null } }
      })
      if (!cur) throw new HttpError(404, 'not_found', 'Không tìm thấy đối tượng')
      await assertClassUsable(input.classId)
      if (input.name !== undefined) {
        const dup = await prisma.scoringTarget.findFirst({
          where: {
            categoryId: cur.categoryId,
            deletedAt: null,
            id: { not: id },
            name: { equals: input.name, mode: 'insensitive' }
          },
          select: { id: true }
        })
        if (dup) throw nameTaken()
      }
      try {
        const row = await prisma.scoringTarget.update({
          where: { id },
          data: input,
          include: targetInclude
        })
        return toTargetRowDto(row)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async removeTarget(id: string, now: Date): Promise<void> {
      const cur = await prisma.scoringTarget.findFirst({
        where: { id, deletedAt: null, category: { deletedAt: null } }
      })
      if (!cur) throw new HttpError(404, 'not_found', 'Không tìm thấy đối tượng')
      const used = await prisma.evaluation.count({ where: { targetId: id } })
      if (used > 0) {
        await prisma.scoringTarget.update({ where: { id }, data: { deletedAt: now } })
      } else {
        await prisma.scoringTarget.delete({ where: { id } })
      }
    }
  }
}
