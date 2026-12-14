import { randomUUID } from 'node:crypto'
import type {
  AnnouncementCreateInput,
  AnnouncementDto,
  AnnouncementExportQuery,
  AnnouncementListDto,
  AnnouncementListQuery,
  AnnouncementUpdateInput
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import {
  ANNOUNCEMENT_FILE_MAX_BYTES,
  ANNOUNCEMENT_MAX_FILES,
  isAnnouncementOffice,
  isAnnouncementPreviewable,
  vnDayRangeUtc
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'
import { cleanFileName, inspectAttachment } from './attachment-files'
import { capabilitiesOf } from '../auth/auth-user'
import type { AuthUser } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import type { AttachmentPreviews } from './attachment-previews'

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
  include: {
    class: { select: { name: true } }
    reads: { select: { userId: true } }
    attachments: true
  }
}>

export function createAnnouncementService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
  storage: ObjectStorage
  previews?: AttachmentPreviews
}) {
  const { prisma, clock, notifier, storage } = deps
  const converterOn = deps.previews?.enabled === true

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

  const previewOf = (f: Row['attachments'][number]) => {
    if (isAnnouncementPreviewable(f.mimeType)) {
      return { previewUrl: storage.signGetUrl(f.storageKey), previewStatus: 'ready' as const }
    }
    if (f.previewState === 'READY' && f.previewKey) {
      return { previewUrl: storage.signGetUrl(f.previewKey), previewStatus: 'ready' as const }
    }
    if (f.previewState === 'PENDING') {
      return {
        previewUrl: null,
        previewStatus: converterOn ? ('pending' as const) : ('none' as const)
      }
    }
    if (f.previewState === 'FAILED') {
      return {
        previewUrl: null,
        previewStatus: converterOn ? ('failed' as const) : ('none' as const)
      }
    }
    return { previewUrl: null, previewStatus: 'none' as const }
  }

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
    attachments: [...r.attachments]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .map((f) => ({
        id: f.id,
        fileName: f.fileName,
        mimeType: f.mimeType,
        size: f.size,
        url: storage.signGetUrl(f.storageKey, { downloadName: f.fileName }),
        ...previewOf(f)
      })),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString()
  })

  const include = {
    class: { select: { name: true } },
    reads: { select: { userId: true } },
    attachments: true
  } satisfies Prisma.AnnouncementInclude

  // Chỉ nạp lượt đọc của chính người xem.
  const includeFor = (actor: AuthUser) => ({
    class: include.class,
    reads: { where: { userId: actor.id }, select: { userId: true } },
    attachments: include.attachments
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

    /** Một thông báo trong phạm vi người xem được (ngoài phạm vi ⇒ 404). */
    async get(actor: AuthUser, id: string): Promise<AnnouncementDto> {
      const r = await prisma.announcement.findFirst({
        where: { AND: [scopeOf(actor), { id }] },
        include: includeFor(actor)
      })
      if (!r) throw new HttpError(404, 'not_found', 'Không tìm thấy thông báo')
      return toDto(actor, r)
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
      // Khóa tệp lấy từ chính câu lệnh xóa (RETURNING): bản PDF vừa chuyển xong cũng được xóa theo.
      const keys = await prisma.$transaction(async (tx) => {
        const gone = await tx.$queryRaw<{ storageKey: string; previewKey: string | null }[]>`
          DELETE FROM "AnnouncementAttachment" WHERE "announcementId" = ${id}::uuid
          RETURNING "storageKey", "previewKey"`
        await tx.announcement.deleteMany({ where: { id } })
        return gone.flatMap((g) => (g.previewKey ? [g.storageKey, g.previewKey] : [g.storageKey]))
      })
      await storage.deleteMany(keys).catch(() => undefined)
    },

    /** Kiểm quyền sửa trước khi đọc nội dung tải lên. */
    async assertEditable(actor: AuthUser, id: string): Promise<void> {
      assertCanEdit(actor, await load(actor, id))
    },

    /** Thêm một tệp đính kèm (đã đọc vào bộ nhớ). Quyền như sửa thông báo. */
    async addAttachment(
      actor: AuthUser,
      id: string,
      file: { fileName: string; data: Uint8Array }
    ): Promise<AnnouncementDto> {
      const cur = await load(actor, id)
      assertCanEdit(actor, cur)
      if (cur.attachments.length >= ANNOUNCEMENT_MAX_FILES) {
        throw new HttpError(
          400,
          'too_many_files',
          `Mỗi thông báo tối đa ${ANNOUNCEMENT_MAX_FILES} tệp đính kèm`
        )
      }
      if (file.data.length === 0) {
        throw new HttpError(400, 'invalid_file', 'Tệp rỗng')
      }
      if (file.data.length > ANNOUNCEMENT_FILE_MAX_BYTES) {
        throw new HttpError(413, 'file_too_large', 'Mỗi tệp tối đa 10 MB')
      }
      const fileName = cleanFileName(file.fileName)
      const { ext, mimeType } = inspectAttachment(fileName, file.data)
      const storageKey = `announcements/${id}/${randomUUID()}.${ext}`
      await storage.put(storageKey, file.data, mimeType)
      try {
        await prisma.$transaction(async (tx) => {
          // Khóa dòng thông báo để hai lần tải đồng thời không vượt giới hạn tệp.
          await tx.$queryRaw`SELECT id FROM "Announcement" WHERE id = ${id}::uuid FOR UPDATE`
          const n = await tx.announcementAttachment.count({ where: { announcementId: id } })
          if (n >= ANNOUNCEMENT_MAX_FILES) {
            throw new HttpError(
              400,
              'too_many_files',
              `Mỗi thông báo tối đa ${ANNOUNCEMENT_MAX_FILES} tệp đính kèm`
            )
          }
          await tx.announcementAttachment.create({
            data: {
              announcementId: id,
              fileName,
              mimeType,
              size: file.data.length,
              storageKey,
              previewState: isAnnouncementOffice(fileName) ? 'PENDING' : 'NONE',
              createdAt: clock.now()
            }
          })
        })
      } catch (e) {
        await storage.delete(storageKey).catch(() => undefined)
        throw e
      }
      deps.previews?.kick()
      return toDto(actor, await load(actor, id))
    },

    async removeAttachment(actor: AuthUser, id: string, attId: string): Promise<AnnouncementDto> {
      const cur = await load(actor, id)
      assertCanEdit(actor, cur)
      const f = cur.attachments.find((x) => x.id === attId)
      if (!f) throw new HttpError(404, 'not_found', 'Không tìm thấy tệp đính kèm')
      const gone = await prisma.$queryRaw<{ storageKey: string; previewKey: string | null }[]>`
        DELETE FROM "AnnouncementAttachment" WHERE id = ${attId}::uuid
        RETURNING "storageKey", "previewKey"`
      const keys = gone.flatMap((g) =>
        g.previewKey ? [g.storageKey, g.previewKey] : [g.storageKey]
      )
      await storage.deleteMany(keys.length > 0 ? keys : [f.storageKey]).catch(() => undefined)
      return toDto(actor, await load(actor, id))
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
