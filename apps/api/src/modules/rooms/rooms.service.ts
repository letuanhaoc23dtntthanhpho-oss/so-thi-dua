import type {
  AreaCreateInput,
  AreaDto,
  AreaListQuery,
  AreaUpdateInput,
  EvaluationImpactDto,
  RoomCreateInput,
  RoomDto,
  RoomListQuery,
  RoomUpdateInput
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { sortByNameNumeric } from '../../lib/sort'
import { skipTake } from '../../lib/table'
import type { ObjectStorage } from '../../lib/storage'
import { countScoringTurns } from '../scoring/counts'
import { collectEvidenceKeys, deleteUnreferencedPhotos } from '../scoring/photos'

const classSelect = { select: { name: true, deletedAt: true } } as const

type WithClass = { classId: string | null; class: { name: string; deletedAt: Date | null } | null }

function classFields(row: WithClass) {
  return {
    classId: row.classId,
    className: row.class?.name ?? null,
    classDeleted: row.class?.deletedAt != null
  }
}

type RoomRow = WithClass & {
  id: string
  name: string
  kind: RoomDto['kind']
  scoringEnabled: boolean
}
type AreaRow = WithClass & { id: string; name: string }

export function toRoomDto(r: RoomRow): RoomDto {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    scoringEnabled: r.scoringEnabled,
    ...classFields(r)
  }
}
export function toAreaDto(a: AreaRow): AreaDto {
  return { id: a.id, name: a.name, ...classFields(a) }
}

function nameTaken(): HttpError {
  return new HttpError(409, 'name_taken', 'Tên đã tồn tại')
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: { code?: string } } | null
  return (
    err?.code === 'P2002' ||
    err?.cause?.code === '23505' ||
    /duplicate key|unique constraint/i.test(err?.message ?? '')
  )
}

export type RoomService = ReturnType<typeof createRoomService>

export function createRoomService(deps: {
  prisma: PrismaClient
  storage: ObjectStorage
  logger: { warn(obj: unknown, msg?: string): void }
}) {
  const { prisma, storage, logger } = deps

  /** Xóa đối tượng (Cascade xóa dòng điểm) rồi, sau commit, dọn ảnh không còn ai dùng. */
  async function removeWithPhotos(
    where: { roomId: string } | { areaId: string },
    del: (tx: Tx) => Promise<number>
  ): Promise<number> {
    const { count, keys } = await prisma.$transaction(async (tx) => {
      const rows = await tx.evaluation.findMany({ where, select: { photoKeys: true } })
      const evidence = await collectEvidenceKeys(tx, where)
      const count = await del(tx)
      return { count, keys: [...rows.flatMap((r) => r.photoKeys), ...evidence] }
    })
    if (count > 0) await deleteUnreferencedPhotos({ prisma, storage, logger }, keys)
    return count
  }

  async function assertClassUsable(classId: string | null | undefined): Promise<void> {
    if (!classId) return
    const c = await prisma.class.findFirst({
      where: { id: classId, deletedAt: null },
      select: { id: true }
    })
    if (!c) throw new HttpError(400, 'class_not_found', 'Lớp không tồn tại hoặc đã bị xóa')
  }

  const notFound = (what: string) => new HttpError(404, 'not_found', `Không tìm thấy ${what}`)

  type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]

  /**
   * Kiểm tên (so sánh chữ thường bằng JS để gấp được cả chữ Việt có dấu, DB có thể không gấp)
   * rồi ghi, trong một giao dịch có khóa advisory theo bảng nên hai request đồng thời được tuần tự hóa.
   * Chỉ mục SQL lower(name) vẫn là lớp chặn cuối (P2002 ⇒ name_taken).
   */
  async function withUniqueName<T>(
    model: 'room' | 'area',
    name: string | undefined,
    exceptId: string | undefined,
    write: (tx: Tx) => Promise<T>
  ): Promise<T> {
    try {
      return await prisma.$transaction(async (tx) => {
        if (name !== undefined) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'name:' + model}))`
          const rows: { id: string; name: string }[] =
            model === 'room'
              ? await tx.room.findMany({ select: { id: true, name: true } })
              : await tx.area.findMany({ select: { id: true, name: true } })
          const key = name.toLowerCase()
          if (rows.some((r) => r.id !== exceptId && r.name.toLowerCase() === key)) throw nameTaken()
        }
        return write(tx)
      })
    } catch (e) {
      if (isUniqueViolation(e)) throw nameTaken()
      throw e
    }
  }

  return {
    async listRooms(): Promise<RoomDto[]> {
      const rows = await prisma.room.findMany({ include: { class: classSelect } })
      return sortByNameNumeric(rows).map(toRoomDto)
    },
    /** Lọc + sắp tên theo số học; phân trang trong bộ nhớ (danh sách nhỏ) để giữ thứ tự 6A < 10A. */
    async listRoomsPaged(q: RoomListQuery): Promise<{ items: RoomDto[]; total: number }> {
      const all = await this.listRoomsFiltered(q)
      const { skip, take } = skipTake(q)
      return { items: all.slice(skip, skip + take), total: all.length }
    },
    async listRoomsFiltered(q: Omit<RoomListQuery, 'page' | 'pageSize'>): Promise<RoomDto[]> {
      const term = q.q?.trim()
      const rows = await prisma.room.findMany({
        where: {
          ...(term ? { name: { contains: term, mode: 'insensitive' as const } } : {}),
          ...(q.kind ? { kind: q.kind } : {}),
          ...(q.classId ? { classId: q.classId } : {}),
          ...(q.scoring ? { scoringEnabled: q.scoring === 'true' } : {})
        },
        include: { class: classSelect }
      })
      return sortByNameNumeric(rows).map(toRoomDto)
    },
    async listAreasPaged(q: AreaListQuery): Promise<{ items: AreaDto[]; total: number }> {
      const all = await this.listAreasFiltered(q)
      const { skip, take } = skipTake(q)
      return { items: all.slice(skip, skip + take), total: all.length }
    },
    async listAreasFiltered(q: Omit<AreaListQuery, 'page' | 'pageSize'>): Promise<AreaDto[]> {
      const term = q.q?.trim()
      const rows = await prisma.area.findMany({
        where: {
          ...(term ? { name: { contains: term, mode: 'insensitive' as const } } : {}),
          ...(q.classId ? { classId: q.classId } : {})
        },
        include: { class: classSelect }
      })
      return sortByNameNumeric(rows).map(toAreaDto)
    },
    async createRoom(input: RoomCreateInput): Promise<RoomDto> {
      await assertClassUsable(input.classId)
      const row = await withUniqueName('room', input.name, undefined, (tx) =>
        tx.room.create({
          data: {
            name: input.name,
            kind: input.kind,
            scoringEnabled: input.scoringEnabled,
            classId: input.classId
          },
          include: { class: classSelect }
        })
      )
      return toRoomDto(row)
    },
    async updateRoom(id: string, input: RoomUpdateInput): Promise<RoomDto> {
      const cur = await prisma.room.findUnique({ where: { id }, select: { id: true } })
      if (!cur) throw notFound('phòng')
      await assertClassUsable(input.classId)
      try {
        const row = await withUniqueName('room', input.name, id, (tx) =>
          tx.room.update({ where: { id }, data: input, include: { class: classSelect } })
        )
        return toRoomDto(row)
      } catch (e) {
        if ((e as { code?: string }).code === 'P2025') throw notFound('phòng')
        throw e
      }
    },
    async removeRoom(id: string): Promise<void> {
      const count = await removeWithPhotos({ roomId: id }, async (tx) => {
        const r = await tx.room.deleteMany({ where: { id } })
        return r.count
      })
      if (count === 0) throw notFound('phòng')
    },
    async roomImpact(id: string): Promise<EvaluationImpactDto> {
      const cur = await prisma.room.findUnique({ where: { id }, select: { id: true } })
      if (!cur) throw notFound('phòng')
      return { evaluations: await countScoringTurns(prisma, { roomId: id }) }
    },

    async listAreas(): Promise<AreaDto[]> {
      const rows = await prisma.area.findMany({ include: { class: classSelect } })
      return sortByNameNumeric(rows).map(toAreaDto)
    },
    async createArea(input: AreaCreateInput): Promise<AreaDto> {
      await assertClassUsable(input.classId)
      const row = await withUniqueName('area', input.name, undefined, (tx) =>
        tx.area.create({
          data: { name: input.name, classId: input.classId },
          include: { class: classSelect }
        })
      )
      return toAreaDto(row)
    },
    async updateArea(id: string, input: AreaUpdateInput): Promise<AreaDto> {
      const cur = await prisma.area.findUnique({ where: { id }, select: { id: true } })
      if (!cur) throw notFound('khu vực')
      await assertClassUsable(input.classId)
      try {
        const row = await withUniqueName('area', input.name, id, (tx) =>
          tx.area.update({ where: { id }, data: input, include: { class: classSelect } })
        )
        return toAreaDto(row)
      } catch (e) {
        if ((e as { code?: string }).code === 'P2025') throw notFound('khu vực')
        throw e
      }
    },
    async removeArea(id: string): Promise<void> {
      const count = await removeWithPhotos({ areaId: id }, async (tx) => {
        const r = await tx.area.deleteMany({ where: { id } })
        return r.count
      })
      if (count === 0) throw notFound('khu vực')
    },
    async areaImpact(id: string): Promise<EvaluationImpactDto> {
      const cur = await prisma.area.findUnique({ where: { id }, select: { id: true } })
      if (!cur) throw notFound('khu vực')
      return { evaluations: await countScoringTurns(prisma, { areaId: id }) }
    }
  }
}
