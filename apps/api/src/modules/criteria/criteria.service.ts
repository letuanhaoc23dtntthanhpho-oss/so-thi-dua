import type { Prisma } from '../../generated/prisma/client.js'
import type {
  CriterionCreateInput,
  CriterionDto,
  CriterionPatchInput,
  CriterionTableQuery,
  LevelInput,
  Paged
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { assertExportSize, skipTake } from '../../lib/table'

export const criterionInclude = {
  levels: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }
} satisfies Prisma.CriterionInclude

type CriterionRow = Prisma.CriterionGetPayload<{ include: typeof criterionInclude }>

export const criterionOrder = [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] as const

export function toCriterionDto(c: CriterionRow): CriterionDto {
  return {
    id: c.id,
    categoryId: c.categoryId,
    name: c.name,
    maxScore: c.maxScore.toNumber(),
    sortOrder: c.sortOrder,
    levels: c.levels.map((l) => ({
      id: l.id,
      code: l.code,
      description: l.description,
      points: l.points.toNumber(),
      unit: l.unit
    }))
  }
}

export type CriteriaService = ReturnType<typeof createCriteriaService>

const nameTaken = () =>
  new HttpError(409, 'name_taken', 'Tên tiêu chí đã tồn tại trong nội dung chấm này')
const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy tiêu chí')

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: { code?: string } } | null
  return (
    err?.code === 'P2002' ||
    err?.cause?.code === '23505' ||
    /duplicate key|unique constraint/i.test(err?.message ?? '')
  )
}

const levelData = (levels: LevelInput[], criterionId: string) =>
  levels.map((l, i) => ({
    criterionId,
    code: l.code || null,
    description: l.description,
    points: l.points,
    unit: l.unit || null,
    sortOrder: i
  }))

export function createCriteriaService(deps: { prisma: PrismaClient }) {
  const { prisma } = deps

  const whereOf = (q: { categoryId: string; q?: string }): Prisma.CriterionWhereInput => {
    const term = q.q?.trim()
    return {
      categoryId: q.categoryId,
      deletedAt: null,
      category: { deletedAt: null },
      ...(term ? { name: { contains: term, mode: 'insensitive' as const } } : {})
    }
  }

  async function assertCategory(categoryId: string): Promise<void> {
    const c = await prisma.scoringCategory.findFirst({
      where: { id: categoryId, deletedAt: null },
      select: { id: true }
    })
    if (!c) throw new HttpError(404, 'not_found', 'Không tìm thấy nội dung chấm')
  }

  async function assertNameFree(categoryId: string, name: string, exceptId?: string) {
    const dup = await prisma.criterion.findFirst({
      where: {
        categoryId,
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {})
      },
      select: { id: true }
    })
    if (dup) throw nameTaken()
  }

  return {
    /** Tiêu chí chưa xóa của một nội dung (phiếu chấm, "Xem tiêu chí"). */
    async listByCategory(categoryId: string): Promise<CriterionDto[]> {
      await assertCategory(categoryId)
      const rows = await prisma.criterion.findMany({
        where: { categoryId, deletedAt: null },
        include: criterionInclude,
        orderBy: [...criterionOrder]
      })
      return rows.map(toCriterionDto)
    },

    async listTable(q: CriterionTableQuery): Promise<Paged<CriterionDto>> {
      const where = whereOf(q)
      const [rows, total] = await Promise.all([
        prisma.criterion.findMany({
          where,
          include: criterionInclude,
          orderBy: [...criterionOrder],
          ...skipTake(q)
        }),
        prisma.criterion.count({ where })
      ])
      return { items: rows.map(toCriterionDto), total }
    },

    async exportRows(q: { categoryId: string; q?: string }): Promise<CriterionDto[]> {
      const where = whereOf(q)
      assertExportSize(await prisma.criterion.count({ where }))
      const rows = await prisma.criterion.findMany({
        where,
        include: criterionInclude,
        orderBy: [...criterionOrder]
      })
      return rows.map(toCriterionDto)
    },

    async create(input: CriterionCreateInput): Promise<CriterionDto> {
      await assertCategory(input.categoryId)
      await assertNameFree(input.categoryId, input.name)
      try {
        const row = await prisma.$transaction(async (tx) => {
          let sortOrder = input.sortOrder
          if (sortOrder === undefined) {
            const max = await tx.criterion.aggregate({
              where: { categoryId: input.categoryId },
              _max: { sortOrder: true }
            })
            sortOrder = (max._max.sortOrder ?? -1) + 1
          }
          const c = await tx.criterion.create({
            data: {
              categoryId: input.categoryId,
              name: input.name,
              maxScore: input.maxScore,
              sortOrder
            }
          })
          if (input.levels.length > 0) {
            await tx.deductionLevel.createMany({ data: levelData(input.levels, c.id) })
          }
          return tx.criterion.findUniqueOrThrow({
            where: { id: c.id },
            include: criterionInclude
          })
        })
        return toCriterionDto(row)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async update(id: string, input: CriterionPatchInput): Promise<CriterionDto> {
      const current = await prisma.criterion.findFirst({ where: { id, deletedAt: null } })
      if (!current) throw notFound()
      if (input.name !== undefined) await assertNameFree(current.categoryId, input.name, id)
      try {
        const row = await prisma.$transaction(async (tx) => {
          const { levels, ...rest } = input
          await tx.criterion.update({ where: { id }, data: rest })
          if (levels !== undefined) {
            // Cập nhật theo id để phiếu đang mở không mất mức; mức không có id thì tạo mới.
            const existing = await tx.deductionLevel.findMany({
              where: { criterionId: id },
              select: { id: true }
            })
            const known = new Set(existing.map((l) => l.id))
            const data = levelData(levels, id)
            const keep = new Set<string>()
            for (const [i, l] of levels.entries()) {
              const { criterionId: _c, ...fields } = data[i]!
              if (l.id && known.has(l.id) && !keep.has(l.id)) {
                keep.add(l.id)
                await tx.deductionLevel.update({ where: { id: l.id }, data: fields })
              } else {
                const made = await tx.deductionLevel.create({ data: data[i]! })
                keep.add(made.id)
              }
            }
            await tx.deductionLevel.deleteMany({
              where: { criterionId: id, id: { notIn: [...keep] } }
            })
          }
          return tx.criterion.findUniqueOrThrow({ where: { id }, include: criterionInclude })
        })
        return toCriterionDto(row)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        if ((e as { code?: unknown }).code === 'P2025') throw notFound()
        throw e
      }
    },

    /** Đã có phiếu ⇒ xóa mềm (phiếu cũ giữ bản chụp); chưa có ⇒ xóa thật. */
    async remove(id: string, now: Date): Promise<void> {
      const current = await prisma.criterion.findFirst({ where: { id, deletedAt: null } })
      if (!current) throw notFound()
      const used = await prisma.evaluation.count({ where: { criterionId: id } })
      if (used > 0) {
        await prisma.criterion.update({ where: { id }, data: { deletedAt: now } })
      } else {
        await prisma.criterion.delete({ where: { id } })
      }
    }
  }
}
