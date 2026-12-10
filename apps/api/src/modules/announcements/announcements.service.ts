import type {
  AnnouncementCreateInput,
  AnnouncementDto,
  AnnouncementExportQuery,
  AnnouncementListDto,
  AnnouncementListQuery,
  AnnouncementUpdateInput
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { vnDayRangeUtc } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import { capabilitiesOf } from '../auth/auth-user'
import type { AuthUser } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'

const FORBIDDEN_ALL = 'Chỉ Quản lý được đăng thông báo cả trường'

/** Người nhận push: cả trường ⇒ mọi user hoạt động trừ Bảo vệ; một lớp ⇒ HS lớp + GVCN. */
export async function announcementRecipientIds(
  prisma: PrismaClient,
  classId: string | null,
  excludeUserId: string
): Promise<string[]> {
  const live = { status: 'ACTIVE' as const, deletedAt: null, lockedAt: null }
  let users: { id: string }[]
  if (classId === null) {
    users = await prisma.user.findMany({
      where: { ...live, role: { not: 'GUARD' } },
      select: { id: true }
    })
  } else {
    const cls = await prisma.class.findUnique({
      where: { id: classId },
      select: { homeroomTeacherId: true }
    })
    users = await prisma.user.findMany({
      where: {
        ...live,
        OR: [
          { role: 'STUDENT', classId },
          ...(cls?.homeroomTeacherId ? [{ id: cls.homeroomTeacherId }] : [])
        ]
      },
      select: { id: true }
    })
  }
  return users.map((u) => u.id).filter((id) => id !== excludeUserId)
}

type Row = Prisma.AnnouncementGetPayload<{
  include: { class: { select: { name: true } }; reads: { select: { userId: true } } }
}>

export function createAnnouncementService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}) {
  const { prisma, clock, notifier } = deps

  const scopeOf = (actor: AuthUser): Prisma.AnnouncementWhereInput =>
    actor.role === 'STUDENT'
      ? { OR: [{ classId: null }, ...(actor.classId ? [{ classId: actor.classId }] : [])] }
      : {}

  const ORDER = [
    { pinned: 'desc' as const },
    { createdAt: 'desc' as const },
    { id: 'asc' as const }
  ]

  const filterOf = (
    actor: AuthUser,
    q: Omit<AnnouncementExportQuery, never>
  ): Prisma.AnnouncementWhereInput => {
    const and: Prisma.AnnouncementWhereInput[] = [scopeOf(actor)]
    if (q.q) {
      and.push({
        OR: [
          { title: { contains: q.q, mode: 'insensitive' } },
          { body: { contains: q.q, mode: 'insensitive' } }
        ]
      })
    }
    if (q.scope === 'SCHOOL') and.push({ classId: null })
    if (q.scope === 'CLASS') and.push({ classId: { not: null } })
    if (q.from || q.to) {
      and.push({
        createdAt: {
          ...(q.from ? { gte: vnDayRangeUtc(q.from).from } : {}),
          ...(q.to ? { lt: vnDayRangeUtc(q.to).to } : {})
        }
      })
    }
    if (q.important) and.push({ priority: { in: ['HIGH', 'URGENT'] } })
    if (q.unread) and.push({ reads: { none: { userId: actor.id } } })
    return { AND: and }
  }
  const isManager = (actor: AuthUser) => capabilitiesOf(actor).isAdmin

  const toDto = (actor: AuthUser, r: Row): AnnouncementDto => ({
    id: r.id,
    title: r.title,
    body: r.body,
    priority: r.priority,
    pinned: r.pinned,
    classId: r.classId,
    className: r.class?.name ?? null,
    authorName: r.authorName,
    read: r.reads.some((x) => x.userId === actor.id),
    canEdit: r.authorId === actor.id || isManager(actor),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString()
  })

  const include = {
    class: { select: { name: true } },
    reads: { select: { userId: true } }
  } satisfies Prisma.AnnouncementInclude

  // Chỉ nạp lượt đọc của chính người xem.
  const includeFor = (actor: AuthUser) => ({
    class: include.class,
    reads: { where: { userId: actor.id }, select: { userId: true } }
  })

  async function assertClass(classId: string): Promise<void> {
    const c = await prisma.class.findFirst({
      where: { id: classId, deletedAt: null },
      select: { id: true }
    })
    if (!c) throw new HttpError(400, 'class_not_found', 'Không tìm thấy lớp')
  }

  async function load(actor: AuthUser, id: string): Promise<Row> {
    const r = await prisma.announcement.findUnique({ where: { id }, include: includeFor(actor) })
    if (!r) throw new HttpError(404, 'not_found', 'Không tìm thấy thông báo')
    return r
  }

  function assertCanEdit(actor: AuthUser, r: { authorId: string | null }): void {
    if (r.authorId !== actor.id && !isManager(actor)) {
      throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
    }
  }

  return {
    async list(actor: AuthUser, q: AnnouncementListQuery): Promise<AnnouncementListDto> {
      const where = filterOf(actor, q)
      const [rows, total, unreadCount] = await Promise.all([
        prisma.announcement.findMany({
          where,
          include: includeFor(actor),
          orderBy: ORDER,
          ...skipTake(q)
        }),
        prisma.announcement.count({ where }),
        prisma.announcement.count({
          where: { AND: [scopeOf(actor), { reads: { none: { userId: actor.id } } }] }
        })
      ])
      return { items: rows.map((r) => toDto(actor, r)), total, unreadCount }
    },

    async exportRows(actor: AuthUser, q: AnnouncementExportQuery): Promise<AnnouncementDto[]> {
      const where = filterOf(actor, q)
      assertExportSize(await prisma.announcement.count({ where }))
      const rows = await prisma.announcement.findMany({
        where,
        include: includeFor(actor),
        orderBy: ORDER
      })
      return rows.map((r) => toDto(actor, r))
    },

    async markRead(actor: AuthUser, id: string): Promise<void> {
      const visible = await prisma.announcement.findFirst({
        where: { AND: [scopeOf(actor), { id }] },
        select: { id: true }
      })
      if (!visible) throw new HttpError(404, 'not_found', 'Không tìm thấy thông báo')
      await prisma.announcementRead.createMany({
        data: [{ announcementId: id, userId: actor.id, readAt: clock.now() }],
        skipDuplicates: true
      })
    },
    async create(actor: AuthUser, input: AnnouncementCreateInput): Promise<AnnouncementDto> {
      if (input.classId === null) {
        if (!isManager(actor)) throw new HttpError(403, 'forbidden', FORBIDDEN_ALL)
      } else {
        await assertClass(input.classId)
      }
      const created = await prisma.announcement.create({
        data: {
          title: input.title,
          body: input.body,
          priority: input.priority,
          pinned: input.pinned,
          classId: input.classId,
          authorId: actor.id,
          authorName: actor.fullName,
          createdAt: clock.now()
        },
        include: includeFor(actor)
      })
      try {
        const ids = await announcementRecipientIds(prisma, created.classId, actor.id)
        await notifier.notify(ids, {
          type: 'announcement_new',
          announcementId: created.id,
          title: created.title
        })
      } catch {
        // Thông báo không bao giờ làm hỏng thao tác chính.
      }
      return toDto(actor, created)
    },

    async update(
      actor: AuthUser,
      id: string,
      input: AnnouncementUpdateInput
    ): Promise<AnnouncementDto> {
      const cur = await load(actor, id)
      assertCanEdit(actor, cur)
      if (input.classId === null && !isManager(actor)) {
        throw new HttpError(403, 'forbidden', FORBIDDEN_ALL)
      }
      if (input.classId) await assertClass(input.classId)
      const updated = await prisma.announcement.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
          ...(input.classId !== undefined ? { classId: input.classId } : {})
        },
        include: includeFor(actor)
      })
      return toDto(actor, updated)
    },

    async remove(actor: AuthUser, id: string): Promise<void> {
      const cur = await load(actor, id)
      assertCanEdit(actor, cur)
      await prisma.announcement.deleteMany({ where: { id } })
    },

    async readAll(actor: AuthUser): Promise<void> {
      const unread = await prisma.announcement.findMany({
        where: { AND: [scopeOf(actor), { reads: { none: { userId: actor.id } } }] },
        select: { id: true }
      })
      if (unread.length === 0) return
      const readAt = clock.now()
      await prisma.announcementRead.createMany({
        data: unread.map((a) => ({ announcementId: a.id, userId: actor.id, readAt })),
        skipDuplicates: true
      })
    }
  }
}
