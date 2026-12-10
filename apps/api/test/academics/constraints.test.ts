import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import {
  createAnnouncement,
  createClass,
  createLeave,
  createTimetableSlot,
  createUser
} from '../helpers/factories'

const prisma = createPrisma(loadEnv().DATABASE_URL)

beforeEach(async () => {
  await resetDb(prisma)
})
afterAll(async () => {
  await prisma.$disconnect()
})

async function setup() {
  const a = await createClass(prisma, 'A')
  const s = await createUser(prisma, { classId: a.id })
  return { a, s }
}

const T0 = new Date('2026-12-09T08:00:00Z')
const T1 = new Date('2026-12-09T11:00:00Z')

function rawLeave(studentId: string, extra: Record<string, unknown> = {}) {
  return prisma.leaveRequest.create({
    data: {
      studentId,
      reason: 'Về nhà',
      plannedOutAt: T0,
      plannedReturnAt: T1,
      createdByName: 'Người tạo',
      ...extra
    } as never
  })
}

describe('TimetableSlot', () => {
  it('accepts Monday morning period 5, rejects afternoon period 5 and day 8', async () => {
    const { a } = await setup()
    await createTimetableSlot(prisma, { classId: a.id, session: 'MORNING', period: 5 })
    await expect(
      createTimetableSlot(prisma, { classId: a.id, session: 'AFTERNOON', period: 5 })
    ).rejects.toThrow(/timetable_slot/)
    await expect(createTimetableSlot(prisma, { classId: a.id, dayOfWeek: 8 })).rejects.toThrow()
    await expect(createTimetableSlot(prisma, { classId: a.id, dayOfWeek: 1 })).rejects.toThrow()
  })

  it('rejects a duplicate (class, day, session, period)', async () => {
    const { a } = await setup()
    await createTimetableSlot(prisma, { classId: a.id })
    await expect(createTimetableSlot(prisma, { classId: a.id })).rejects.toMatchObject({
      code: 'P2002'
    })
  })

  it('cascades when the class is hard-deleted', async () => {
    const { a } = await setup()
    await createTimetableSlot(prisma, { classId: a.id })
    await prisma.class.delete({ where: { id: a.id } })
    expect(await prisma.timetableSlot.count()).toBe(0)
  })
})

describe('LeaveRequest CHECKs', () => {
  it('leave_planned', async () => {
    const { s } = await setup()
    await expect(rawLeave(s.id, { plannedReturnAt: T0 })).rejects.toThrow(/leave_planned/)
  })
  it('leave_reason', async () => {
    const { s } = await setup()
    await expect(rawLeave(s.id, { reason: '' })).rejects.toThrow(/leave_reason/)
    await expect(rawLeave(s.id, { reason: 'x'.repeat(501) })).rejects.toThrow(/leave_reason/)
  })
  it('leave_status_fields', async () => {
    const { s } = await setup()
    await expect(rawLeave(s.id, { status: 'REJECTED', decidedAt: T0 })).rejects.toThrow(
      /leave_status_fields/
    )
    await expect(rawLeave(s.id, { isAdHoc: true })).rejects.toThrow()
    await expect(rawLeave(s.id, { status: 'CANCELLED' })).rejects.toThrow(/leave_status_fields/)
    await expect(rawLeave(s.id, { status: 'APPROVED' })).rejects.toThrow(/leave_status_fields/)
  })
  it('leave_adhoc', async () => {
    const { s } = await setup()
    await expect(rawLeave(s.id, { isAdHoc: true, status: 'APPROVED' })).rejects.toThrow(
      /leave_adhoc/
    )
  })
  it('leave_ack_adhoc', async () => {
    const { s } = await setup()
    await expect(
      rawLeave(s.id, { status: 'APPROVED', decidedAt: T0, acknowledgedAt: T0 })
    ).rejects.toThrow(/leave_ack_adhoc/)
  })
  it('leave_out_approved', async () => {
    const { s } = await setup()
    await expect(rawLeave(s.id, { outAt: T0, outConfirmedByName: 'Bảo vệ' })).rejects.toThrow(
      /leave_out_approved/
    )
  })
  it('leave_return_after_out', async () => {
    const { s } = await setup()
    await expect(
      rawLeave(s.id, {
        status: 'APPROVED',
        decidedAt: T0,
        outAt: T1,
        outConfirmedByName: 'Bảo vệ',
        returnedAt: T0,
        returnConfirmedAt: T0,
        returnConfirmedByName: 'Bảo vệ'
      })
    ).rejects.toThrow(/leave_return_after_out/)
  })
  it('leave_out_confirmer', async () => {
    const { s } = await setup()
    await expect(rawLeave(s.id, { status: 'APPROVED', decidedAt: T0, outAt: T0 })).rejects.toThrow(
      /leave_out_confirmer/
    )
  })
  it('leave_return_confirmer', async () => {
    const { s } = await setup()
    await expect(
      rawLeave(s.id, {
        status: 'APPROVED',
        decidedAt: T0,
        outAt: T0,
        outConfirmedByName: 'Bảo vệ',
        returnedAt: T1
      })
    ).rejects.toThrow(/leave_return_confirmer/)
  })
})

describe('leave_one_outside', () => {
  it('allows one open outing per student; a returned one does not count', async () => {
    const { s } = await setup()
    await createLeave(prisma, { studentId: s.id, status: 'APPROVED', outAt: T0 })
    await expect(
      createLeave(prisma, { studentId: s.id, status: 'APPROVED', outAt: T0 })
    ).rejects.toMatchObject({ code: 'P2002' })

    const other = await createUser(prisma, { classId: s.classId })
    await createLeave(prisma, {
      studentId: other.id,
      status: 'APPROVED',
      outAt: T0,
      returnedAt: T1
    })
    await createLeave(prisma, { studentId: other.id, status: 'APPROVED', outAt: T1 })
    expect(await prisma.leaveRequest.count({ where: { studentId: other.id } })).toBe(2)
  })
})

describe('createLeave factory', () => {
  it('produces valid rows for every combination', async () => {
    const { a, s } = await setup()
    const mk = (i: Parameters<typeof createLeave>[1]) => createLeave(prisma, i)
    const p = await mk({ studentId: s.id })
    expect(p.status).toBe('PENDING')
    expect(p.classId).toBe(a.id)
    expect((await mk({ studentId: s.id, status: 'APPROVED' })).decidedAt).not.toBeNull()
    const r = await mk({ studentId: s.id, status: 'REJECTED' })
    expect(r.decisionNote).toBe('Không đồng ý')
    expect((await mk({ studentId: s.id, status: 'CANCELLED' })).cancelledAt).not.toBeNull()
    const adhoc = await mk({ studentId: s.id, isAdHoc: true, returnedAt: T1 })
    expect(adhoc.status).toBe('APPROVED')
    expect(adhoc.outAt).toEqual(T0)
    expect(adhoc.returnConfirmedAt).toEqual(T1)
    const out = await mk({ studentId: s.id, status: 'APPROVED', outAt: T0 })
    expect(out.outConfirmedByName).toBe('Bảo vệ thử')
    const back = await mk({ studentId: s.id, status: 'APPROVED', outAt: T0, returnedAt: T1 })
    expect(back.returnConfirmedByName).toBe('Bảo vệ thử')
  })

  it('classId null is kept', async () => {
    const { s } = await setup()
    expect((await createLeave(prisma, { studentId: s.id, classId: null })).classId).toBeNull()
  })
})

describe('LeaveRequest relations', () => {
  it('cascades on student delete and nulls classId on class delete', async () => {
    const { a, s } = await setup()
    const keep = await createUser(prisma, { classId: a.id })
    const l1 = await createLeave(prisma, { studentId: s.id })
    const l2 = await createLeave(prisma, { studentId: keep.id })
    await prisma.user.delete({ where: { id: s.id } })
    expect(await prisma.leaveRequest.findUnique({ where: { id: l1.id } })).toBeNull()
    await prisma.class.delete({ where: { id: a.id } })
    expect(
      (await prisma.leaveRequest.findUniqueOrThrow({ where: { id: l2.id } })).classId
    ).toBeNull()
  })
})

describe('Announcement', () => {
  it('announcement_text CHECK', async () => {
    await expect(createAnnouncement(prisma, { title: '' })).rejects.toThrow(/announcement_text/)
    await expect(createAnnouncement(prisma, { title: 'x'.repeat(201) })).rejects.toThrow(
      /announcement_text/
    )
    await expect(createAnnouncement(prisma, { body: '' })).rejects.toThrow(/announcement_text/)
    await expect(createAnnouncement(prisma, { body: 'x'.repeat(5001) })).rejects.toThrow(
      /announcement_text/
    )
    await createAnnouncement(prisma, { body: 'x'.repeat(5000), title: 'x'.repeat(200) })
  })

  it('cascades from class and to reads; read is unique per user', async () => {
    const { a, s } = await setup()
    const ann = await createAnnouncement(prisma, { classId: a.id })
    await prisma.announcementRead.create({ data: { announcementId: ann.id, userId: s.id } })
    await expect(
      prisma.announcementRead.create({ data: { announcementId: ann.id, userId: s.id } })
    ).rejects.toMatchObject({ code: 'P2002' })
    await prisma.announcement.delete({ where: { id: ann.id } })
    expect(await prisma.announcementRead.count()).toBe(0)

    const ann2 = await createAnnouncement(prisma, { classId: a.id })
    await createAnnouncement(prisma, { classId: null })
    await prisma.announcementRead.create({ data: { announcementId: ann2.id, userId: s.id } })
    await prisma.class.delete({ where: { id: a.id } })
    expect(await prisma.announcement.count()).toBe(1)
    expect(await prisma.announcementRead.count()).toBe(0)
  })

  it('deleting a reader removes their reads', async () => {
    const { s } = await setup()
    const ann = await createAnnouncement(prisma, {})
    await prisma.announcementRead.create({ data: { announcementId: ann.id, userId: s.id } })
    await prisma.user.delete({ where: { id: s.id } })
    expect(await prisma.announcementRead.count()).toBe(0)
  })
})
