import { Prisma } from '../../generated/prisma/client.js'
import {
  addDays,
  compareClassesBySchoolOrder,
  findTeacherClashes,
  gradeOfClassName,
  isWeekStart,
  vnDayKey,
  weekStartOf,
  type TimetableCellInput,
  type TimetableClashDto,
  type TimetableDto,
  type TimetableSchoolDto,
  type TimetableSlotDto,
  type TimetableTeacherDto
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import { announcementRecipientIds } from '../announcements/announcements.service'

export const TIMETABLE_TEACHER_ROLES = [
  'TEACHER',
  'HOMEROOM_TEACHER',
  'PRINCIPAL',
  'VICE_PRINCIPAL'
] as const

type Db = PrismaClient | Prisma.TransactionClient
type SlotRow = Prisma.TimetableSlotGetPayload<object>

const notFound = (classId?: string) =>
  new HttpError(404, 'not_found', 'Không tìm thấy lớp', classId ? { classId } : undefined)
const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`)
const toDay = (d: Date) => d.toISOString().slice(0, 10)
const cellKey = (c: { dayOfWeek: number; session: string; period: number }) =>
  `${c.dayOfWeek}|${c.session}|${c.period}`
const sessionRank = (s: string) => (s === 'MORNING' ? 0 : 1)

function toSlotDtos(rows: readonly SlotRow[]): TimetableSlotDto[] {
  return rows
    .map((r) => ({
      id: r.id,
      dayOfWeek: r.dayOfWeek,
      session: r.session,
      period: r.period,
      subject: r.subject,
      teacherId: r.teacherId,
      teacherName: r.teacherName
    }))
    .sort(
      (x, y) =>
        x.dayOfWeek - y.dayOfWeek ||
        sessionRank(x.session) - sessionRank(y.session) ||
        x.period - y.period
    )
}

type CellSig = { subject: string; teacherId: string | null }
type Cell = TimetableCellInput

/** Ô thay đổi giữa hai lịch: danh sách teacherId liên quan (cũ và mới). */
function diffCells(
  before: readonly Cell[],
  after: readonly Cell[]
): { changed: boolean; teacherIds: Set<string> } {
  const a = new Map<string, CellSig>(before.map((c) => [cellKey(c), c]))
  const b = new Map<string, CellSig>(after.map((c) => [cellKey(c), c]))
  const teacherIds = new Set<string>()
  let changed = false
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k)
    const y = b.get(k)
    if (x && y && x.subject === y.subject && x.teacherId === y.teacherId) continue
    changed = true
    if (x?.teacherId) teacherIds.add(x.teacherId)
    if (y?.teacherId) teacherIds.add(y.teacherId)
  }
  return { changed, teacherIds }
}

export function createTimetableService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}) {
  const { prisma, clock, notifier } = deps

  const teacherWhere = {
    role: { in: [...TIMETABLE_TEACHER_ROLES] },
    status: 'ACTIVE' as const,
    deletedAt: null,
    lockedAt: null
  }

  function thisWeek(): string {
    return weekStartOf(vnDayKey(clock.now()))
  }

  /** Tuần hợp lệ: mặc định tuần này; chỉ nhận tuần này / tuần sau. */
  function resolveWeek(week: string | undefined): string {
    const cur = thisWeek()
    if (week === undefined) return cur
    if (!isWeekStart(week) || (week !== cur && week !== addDays(cur, 7))) {
      throw new HttpError(400, 'invalid_week', 'Chỉ xem/sửa được tuần này và tuần sau')
    }
    return week
  }

  /** Đọc nhất quán (một snapshot) để version và dữ liệu luôn khớp nhau. */
  function snapshot<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn, { isolationLevel: 'RepeatableRead' })
  }

  /** Phiên bản toàn trường của tuần W: tổng revision + số dòng của các tuần ≤ W (revision tăng đơn điệu mỗi lần ghi). */
  async function versionOf(db: Db, week: string): Promise<string> {
    const r = await db.timetableClassWeek.aggregate({
      where: { weekStart: { lte: toDate(week) } },
      _sum: { revision: true },
      _count: { _all: true }
    })
    return `v2:${r._sum.revision ?? 0}:${r._count._all}`
  }

  /** Lịch hiệu lực (bản gần nhất ≤ W) của các lớp. */
  async function effective(
    db: Db,
    week: string,
    classIds: string[]
  ): Promise<Map<string, SlotRow[]>> {
    const out = new Map<string, SlotRow[]>(classIds.map((id) => [id, []]))
    if (classIds.length === 0) return out
    const lte = toDate(week)
    const weeks = await db.timetableClassWeek.findMany({
      where: { classId: { in: classIds }, weekStart: { lte } },
      select: { classId: true, weekStart: true }
    })
    const latest = new Map<string, string>()
    for (const w of weeks) {
      const d = toDay(w.weekStart)
      const cur = latest.get(w.classId)
      if (!cur || d > cur) latest.set(w.classId, d)
    }
    if (latest.size === 0) return out
    const rows = await db.timetableSlot.findMany({
      where: { classId: { in: [...latest.keys()] }, weekStart: { lte } }
    })
    for (const r of rows) {
      if (toDay(r.weekStart) === latest.get(r.classId)) out.get(r.classId)?.push(r)
    }
    return out
  }

  async function loadClass(db: Db, classId: string, week: string): Promise<TimetableDto> {
    const cls = await db.class.findFirst({
      where: { id: classId, deletedAt: null },
      select: { id: true, name: true }
    })
    if (!cls) throw notFound(classId)
    const eff = await effective(db, week, [classId])
    return {
      classId: cls.id,
      className: cls.name,
      weekStart: week,
      version: await versionOf(db, week),
      slots: toSlotDtos(eff.get(classId) ?? [])
    }
  }

  async function loadSchool(db: Db, week: string): Promise<TimetableSchoolDto> {
    const classes = (
      await db.class.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true }
      })
    ).sort(compareClassesBySchoolOrder)
    const eff = await effective(
      db,
      week,
      classes.map((c) => c.id)
    )
    return {
      weekStart: week,
      version: await versionOf(db, week),
      classes: classes.map((c) => ({
        id: c.id,
        name: c.name,
        grade: gradeOfClassName(c.name),
        slots: toSlotDtos(eff.get(c.id) ?? [])
      }))
    }
  }

  /** Lưu lịch của các lớp trong tuần `week` (dùng chung cho lưu toàn trường và từng lớp). */
  async function applySave<T>(
    actor: AuthUser,
    week: string,
    baseVersion: string,
    inputs: { classId: string; slots: TimetableCellInput[] }[],
    withClassId: boolean,
    build: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    const changedClasses: { id: string; name: string; teacherIds: Set<string> }[] = []

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'timetable:all'}))`
      if ((await versionOf(tx, week)) !== baseVersion) {
        throw new HttpError(409, 'timetable_conflict', 'Lịch đã bị người khác sửa, hãy tải lại')
      }
      const live = await tx.class.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true }
      })
      const names = new Map(live.map((c) => [c.id, c.name]))
      const missing = inputs.find((i) => !names.has(i.classId))
      if (missing) throw notFound(missing.classId)

      const teacherIds = [
        ...new Set(inputs.flatMap((i) => i.slots.map((s) => s.teacherId)).filter((x) => x !== null))
      ]
      const found = teacherIds.length
        ? await tx.user.findMany({
            where: { id: { in: teacherIds }, ...teacherWhere },
            select: { id: true, fullName: true }
          })
        : []
      const teacherNames = new Map(found.map((u) => [u.id, u.fullName]))
      const bad = inputs.flatMap((i) =>
        i.slots
          .filter((s) => s.teacherId !== null && !teacherNames.has(s.teacherId))
          .map((s) => ({
            ...(withClassId ? { classId: i.classId } : {}),
            dayOfWeek: s.dayOfWeek,
            session: s.session,
            period: s.period
          }))
      )
      if (bad.length > 0) {
        throw new HttpError(400, 'invalid_teacher', 'Giáo viên không hợp lệ', { cells: bad })
      }

      const before = await effective(
        tx,
        week,
        live.map((c) => c.id)
      )
      const after = new Map<string, readonly Cell[]>([...before.entries()])
      const changed = new Map<string, Set<string>>()
      for (const i of inputs) {
        after.set(i.classId, i.slots)
        const d = diffCells(before.get(i.classId) ?? [], i.slots)
        if (d.changed) changed.set(i.classId, d.teacherIds)
      }

      const clashes: TimetableClashDto[] = findTeacherClashes(
        [...after.entries()].map(([classId, slots]) => ({
          classId,
          slots
        }))
      ).filter((c) => c.classIds.some((id) => changed.has(id)))
      if (clashes.length > 0) {
        throw new HttpError(400, 'teacher_clash', 'Giáo viên bị trùng tiết', clashes)
      }

      const weekDate = toDate(week)
      for (const i of inputs) {
        if (!changed.has(i.classId)) continue
        await tx.timetableClassWeek.upsert({
          where: { classId_weekStart: { classId: i.classId, weekStart: weekDate } },
          create: { classId: i.classId, weekStart: weekDate, updatedById: actor.id, revision: 1 },
          update: { updatedById: actor.id, revision: { increment: 1 } }
        })
        await tx.timetableSlot.deleteMany({ where: { classId: i.classId, weekStart: weekDate } })
        await tx.timetableSlot.createMany({
          data: i.slots.map((s) => ({
            classId: i.classId,
            weekStart: weekDate,
            dayOfWeek: s.dayOfWeek,
            session: s.session,
            period: s.period,
            subject: s.subject,
            teacherId: s.teacherId,
            teacherName: s.teacherId ? (teacherNames.get(s.teacherId) ?? null) : null
          }))
        })
        changedClasses.push({
          id: i.classId,
          name: names.get(i.classId) ?? '',
          teacherIds: changed.get(i.classId) ?? new Set()
        })
      }

      // Tuần sau kế thừa lịch tuần này nếu lớp chưa có lịch riêng: kiểm tra trùng tiết ở tuần sau.
      if (week === thisWeek() && changedClasses.length > 0) {
        const next = addDays(week, 7)
        const own = await tx.timetableClassWeek.findMany({
          where: {
            classId: { in: changedClasses.map((c) => c.id) },
            weekStart: toDate(next)
          },
          select: { classId: true }
        })
        const ownIds = new Set(own.map((o) => o.classId))
        const inheriting = new Set(changedClasses.map((c) => c.id).filter((id) => !ownIds.has(id)))
        if (inheriting.size > 0) {
          const nextEff = await effective(
            tx,
            next,
            live.map((c) => c.id)
          )
          const nextClashes = findTeacherClashes(
            [...nextEff.entries()].map(([classId, slots]) => ({ classId, slots }))
          )
            .filter((c) => c.classIds.some((id) => inheriting.has(id)))
            .map((c) => ({ ...c, week: next }))
          if (nextClashes.length > 0) {
            throw new HttpError(
              400,
              'teacher_clash',
              'Giáo viên bị trùng tiết ở tuần sau (lịch tuần sau kế thừa tuần này)',
              nextClashes
            )
          }
        }
      }
      return build(tx)
    })

    // Gửi thông báo sau khi commit, không chặn phản hồi (lỗi đã được nuốt trong notifyChanged).
    void notifyChanged(actor, week, changedClasses)
    return result
  }

  /** HS + GVCN lớp đổi; GV có tiết đổi. Mỗi người tối đa 1 thông báo; lỗi không làm hỏng việc lưu. */
  async function notifyChanged(
    actor: AuthUser,
    week: string,
    changed: { id: string; name: string; teacherIds: Set<string> }[]
  ): Promise<void> {
    if (changed.length === 0) return
    try {
      const notified = new Set<string>([actor.id])
      const recipients = await Promise.all(
        changed.map((c) => announcementRecipientIds(prisma, c.id, actor.id))
      )
      const sends: Promise<unknown>[] = []
      changed.forEach((c, idx) => {
        const ids = (recipients[idx] ?? []).filter((id) => !notified.has(id))
        ids.forEach((id) => notified.add(id))
        sends.push(
          notifier.notify(ids, { type: 'timetable_changed', className: c.name, weekStart: week })
        )
      })
      await Promise.all(sends)
      const allTeachers = new Set(changed.flatMap((c) => [...c.teacherIds]))
      const live = allTeachers.size
        ? await prisma.user.findMany({
            where: {
              id: { in: [...allTeachers] },
              status: 'ACTIVE',
              deletedAt: null,
              lockedAt: null
            },
            select: { id: true }
          })
        : []
      const ids = live.map((u) => u.id).filter((id) => !notified.has(id))
      await notifier.notify(ids, { type: 'timetable_teaching_changed', weekStart: week })
    } catch {
      // Thông báo không bao giờ làm hỏng thao tác chính.
    }
  }

  return {
    async get(actor: AuthUser, q: { classId?: string; week?: string }): Promise<TimetableDto> {
      const week = resolveWeek(q.week)
      if (actor.role === 'STUDENT') {
        if (!actor.classId || (q.classId && q.classId !== actor.classId)) {
          throw new HttpError(403, 'forbidden', 'Bạn không có quyền xem lịch lớp khác')
        }
        const classId = actor.classId
        return snapshot((tx) => loadClass(tx, classId, week))
      }
      if (!q.classId) throw new HttpError(400, 'class_required', 'Vui lòng chọn lớp')
      const classId = q.classId
      return snapshot((tx) => loadClass(tx, classId, week))
    },

    async school(q: { week?: string }): Promise<TimetableSchoolDto> {
      return snapshot((tx) => loadSchool(tx, resolveWeek(q.week)))
    },

    async saveSchool(
      actor: AuthUser,
      input: {
        week: string
        baseVersion: string
        classes: { classId: string; slots: TimetableCellInput[] }[]
      }
    ): Promise<TimetableSchoolDto> {
      const week = resolveWeek(input.week)
      return applySave(actor, week, input.baseVersion, input.classes, true, (tx) =>
        loadSchool(tx, week)
      )
    },

    async save(
      actor: AuthUser,
      classId: string,
      input: { week: string; baseVersion: string; slots: TimetableCellInput[] }
    ): Promise<TimetableDto> {
      const week = resolveWeek(input.week)
      return applySave(
        actor,
        week,
        input.baseVersion,
        [{ classId, slots: input.slots }],
        false,
        (tx) => loadClass(tx, classId, week)
      )
    },

    async teachers(): Promise<TimetableTeacherDto[]> {
      const rows = await prisma.user.findMany({
        where: teacherWhere,
        select: { id: true, fullName: true, email: true }
      })
      return rows.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
    }
  }
}

export type TimetableService = ReturnType<typeof createTimetableService>
