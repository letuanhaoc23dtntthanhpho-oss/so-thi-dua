import type { Criterion, ScoringTab } from '../../generated/prisma/client.js'
import type {
  CriterionCreateInput,
  CriterionDto,
  CriterionTableQuery,
  CriterionUpdateInput,
  Paged
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { assertExportSize, skipTake } from '../../lib/table'

export type CriteriaService = {
  list(tab?: ScoringTab): Promise<CriterionDto[]>
  listTable(q: CriterionTableQuery): Promise<Paged<CriterionDto>>
  exportRows(q: Omit<CriterionTableQuery, 'page' | 'pageSize'>): Promise<CriterionDto[]>
  create(input: CriterionCreateInput): Promise<CriterionDto>
  update(id: string, input: CriterionUpdateInput): Promise<CriterionDto>
  remove(id: string): Promise<void>
}

const nameTaken = () => new HttpError(409, 'name_taken', 'Tên tiêu chí đã tồn tại trong tab này')
const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy tiêu chí')

const toDto = (c: Criterion): CriterionDto => ({
  id: c.id,
  tab: c.tab,
  name: c.name,
  maxScore: c.maxScore.toNumber()
})

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'P2002'
}

const ORDER = [{ createdAt: 'asc' }, { id: 'asc' }] as const

function whereOf(q: { tab?: ScoringTab; q?: string }) {
  const term = q.q?.trim()
  return {
    ...(q.tab ? { tab: q.tab } : {}),
    ...(term ? { name: { contains: term, mode: 'insensitive' as const } } : {})
  }
}

export function createCriteriaService(deps: { prisma: PrismaClient }): CriteriaService {
  const { prisma } = deps

  return {
    async list(tab) {
      const rows = await prisma.criterion.findMany({
        where: tab ? { tab } : {},
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
      })
      return rows.map(toDto)
    },

    async listTable(q) {
      const where = whereOf(q)
      const [rows, total] = await Promise.all([
        prisma.criterion.findMany({ where, orderBy: [...ORDER], ...skipTake(q) }),
        prisma.criterion.count({ where })
      ])
      return { items: rows.map(toDto), total }
    },

    async exportRows(q) {
      const where = whereOf(q)
      assertExportSize(await prisma.criterion.count({ where }))
      return (await prisma.criterion.findMany({ where, orderBy: [...ORDER] })).map(toDto)
    },

    async create(input) {
      const dup = await prisma.criterion.findFirst({
        where: { tab: input.tab, name: { equals: input.name, mode: 'insensitive' } },
        select: { id: true }
      })
      if (dup) throw nameTaken()
      try {
        return toDto(await prisma.criterion.create({ data: input }))
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async update(id, input) {
      const current = await prisma.criterion.findUnique({ where: { id } })
      if (!current) throw notFound()
      if (input.name !== undefined) {
        const dup = await prisma.criterion.findFirst({
          where: {
            tab: current.tab,
            id: { not: id },
            name: { equals: input.name, mode: 'insensitive' }
          },
          select: { id: true }
        })
        if (dup) throw nameTaken()
      }
      try {
        return toDto(await prisma.criterion.update({ where: { id }, data: input }))
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        if ((e as { code?: unknown }).code === 'P2025') throw notFound()
        throw e
      }
    },

    async remove(id) {
      try {
        await prisma.criterion.delete({ where: { id } })
      } catch (e) {
        if ((e as { code?: unknown }).code === 'P2025') throw notFound()
        throw e
      }
    }
  }
}
