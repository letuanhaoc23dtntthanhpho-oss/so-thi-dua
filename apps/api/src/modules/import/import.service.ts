import type { ImportCounts, ImportErrorDto, ImportMoveDto, ImportPreviewDto } from '@sotd/shared'
import { normalizeEmail } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import type { ParsedImport } from './import.parser'

type Db = Pick<PrismaClient, 'class' | 'room' | 'area' | 'department' | 'user'>
type Sheet = ImportErrorDto['sheet']
type RoomKind = 'DORM' | 'FUNCTIONAL'

const SHEET_ORDER: Sheet[] = ['Lop', 'Phong', 'KhuVuc', 'To']
const emptyCounts = (): ImportCounts => ({
  classes: 0,
  rooms: 0,
  areas: 0,
  departments: 0,
  members: 0
})

/** Khóa so khớp tên: không phân biệt hoa thường (JS, gấp được chữ Việt có dấu), gộp dạng Unicode. */
const keyOf = (s: string): string => s.normalize('NFC').toLowerCase()
const clean = (s: string): string => s.normalize('NFC').trim()

type Teacher = {
  id: string
  fullName: string
  departmentId: string | null
  departmentName: string | null
}

type Plan = {
  preview: ImportPreviewDto
  apply: (tx: Db) => Promise<void>
}

async function buildPlan(db: Db, parsed: ParsedImport): Promise<Plan> {
  const errors: ImportErrorDto[] = []
  const warnings: ImportErrorDto[] = []
  const errorRows = new Set<string>()
  const err = (sheet: Sheet, row: number, message: string): void => {
    errors.push({ sheet, row, message })
    errorRows.add(`${sheet}:${row}`)
  }
  const bad = (sheet: Sheet, row: number): boolean => errorRows.has(`${sheet}:${row}`)

  // ---- Dữ liệu hiện có ----
  const [classes, rooms, areas, departments] = await Promise.all([
    db.class.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, homeroomTeacherId: true }
    }),
    db.room.findMany({ select: { id: true, name: true } }),
    db.area.findMany({ select: { id: true, name: true } }),
    db.department.findMany({ select: { id: true, name: true, leaderId: true } })
  ])
  const classByKey = new Map(classes.map((c) => [keyOf(c.name), c]))
  const roomByKey = new Map(rooms.map((r) => [keyOf(r.name), r]))
  const areaByKey = new Map(areas.map((a) => [keyOf(a.name), a]))
  const deptByKey = new Map(departments.map((d) => [keyOf(d.name), d]))
  const deptById = new Map(departments.map((d) => [d.id, d]))

  // ---- GV theo email ----
  const emails = new Set<string>()
  for (const r of parsed.Lop) if (r.email) emails.add(normalizeEmail(r.email))
  for (const r of parsed.To) if (r.email) emails.add(normalizeEmail(r.email))
  const teacherRows = emails.size
    ? await db.user.findMany({
        where: { email: { in: [...emails] }, role: 'TEACHER', status: 'ACTIVE', deletedAt: null },
        select: {
          id: true,
          email: true,
          fullName: true,
          departmentId: true,
          department: { select: { name: true } }
        }
      })
    : []
  const teacherByEmail = new Map<string, Teacher>(
    teacherRows.map((t) => [
      t.email,
      {
        id: t.id,
        fullName: t.fullName,
        departmentId: t.departmentId,
        departmentName: t.department?.name ?? null
      }
    ])
  )
  const findTeacher = (
    sheet: Sheet,
    row: number,
    rawEmail: string
  ): { email: string; t: Teacher } | null => {
    const email = normalizeEmail(rawEmail)
    const t = teacherByEmail.get(email)
    if (!t) {
      err(sheet, row, `Không tìm thấy giáo viên đang hoạt động với email ${email}`)
      return null
    }
    return { email, t }
  }

  const create = emptyCounts()
  const update = emptyCounts()
  const moves: ImportMoveDto[] = []

  // ---- Lop ----
  const fileClassKeys = new Set<string>()
  for (const r of parsed.Lop) if (r.name) fileClassKeys.add(keyOf(clean(r.name)))
  const classKnown = (name: string): boolean => {
    const k = keyOf(clean(name))
    return classByKey.has(k) || fileClassKeys.has(k)
  }

  type ClassOp = { name: string; key: string; existingId: string | null; teacherId: string | null }
  const classOps: ClassOp[] = []
  {
    const first = new Map<string, number>()
    const pending: { row: number; op: ClassOp }[] = []
    for (const r of parsed.Lop) {
      const name = clean(r.name)
      if (!name) {
        err('Lop', r.row, 'Thiếu tên')
        continue
      }
      if (name.length > 50) err('Lop', r.row, 'Tên lớp tối đa 50 ký tự')
      const key = keyOf(name)
      const dupOf = first.get(key)
      if (dupOf !== undefined) err('Lop', r.row, `Trùng tên với dòng ${dupOf}`)
      else first.set(key, r.row)
      const teacher = r.email ? findTeacher('Lop', r.row, r.email) : null
      const existing = classByKey.get(key)
      if (existing && !r.email) {
        warnings.push({
          sheet: 'Lop',
          row: r.row,
          message: `Lớp "${existing.name}" để trống GVCN: sẽ giữ nguyên GVCN hiện tại — kiểm tra lại`
        })
      }
      pending.push({
        row: r.row,
        op: { name, key, existingId: existing?.id ?? null, teacherId: teacher?.t.id ?? null }
      })
    }
    for (const p of pending) {
      if (bad('Lop', p.row)) continue
      classOps.push(p.op)
      if (p.op.existingId) update.classes++
      else create.classes++
    }
  }

  // ---- Phong ----
  type RoomOp = {
    name: string
    existingId: string | null
    kind: RoomKind
    scoring: boolean
    classKey: string | null
  }
  const roomOps: RoomOp[] = []
  {
    const first = new Map<string, number>()
    const pending: { row: number; op: RoomOp }[] = []
    for (const r of parsed.Phong) {
      const name = clean(r.name)
      if (!name) err('Phong', r.row, 'Thiếu tên')
      else if (name.length > 100) err('Phong', r.row, 'Tên phòng tối đa 100 ký tự')
      let kind: RoomKind = 'DORM'
      const k = keyOf(clean(r.kind))
      if (k === '') kind = 'DORM'
      else if (k === 'kí túc' || k === 'ký túc') kind = 'DORM'
      else if (k === 'chức năng') kind = 'FUNCTIONAL'
      else err('Phong', r.row, 'Loại phải là "Kí túc" hoặc "Chức năng"')
      let scoring = true
      const s = keyOf(clean(r.scoring))
      if (s === '' || s === 'có') scoring = true
      else if (s === 'không') scoring = false
      else err('Phong', r.row, 'Chấm phải là "Có" hoặc "Không"')
      let classKey: string | null = null
      if (r.cls) {
        if (classKnown(r.cls)) classKey = keyOf(clean(r.cls))
        else err('Phong', r.row, `Lớp "${clean(r.cls)}" không tồn tại`)
      }
      if (name) {
        const key = keyOf(name)
        const dupOf = first.get(key)
        if (dupOf !== undefined) err('Phong', r.row, `Trùng tên với dòng ${dupOf}`)
        else first.set(key, r.row)
        pending.push({
          row: r.row,
          op: { name, existingId: roomByKey.get(key)?.id ?? null, kind, scoring, classKey }
        })
      }
    }
    for (const p of pending) {
      if (bad('Phong', p.row)) continue
      roomOps.push(p.op)
      if (p.op.existingId) update.rooms++
      else create.rooms++
    }
  }

  // ---- KhuVuc ----
  type AreaOp = { name: string; existingId: string | null; classKey: string | null }
  const areaOps: AreaOp[] = []
  {
    const first = new Map<string, number>()
    const pending: { row: number; op: AreaOp }[] = []
    for (const r of parsed.KhuVuc) {
      const name = clean(r.name)
      if (!name) err('KhuVuc', r.row, 'Thiếu tên')
      else if (name.length > 100) err('KhuVuc', r.row, 'Tên khu vực tối đa 100 ký tự')
      let classKey: string | null = null
      if (r.cls) {
        if (classKnown(r.cls)) classKey = keyOf(clean(r.cls))
        else err('KhuVuc', r.row, `Lớp "${clean(r.cls)}" không tồn tại`)
      }
      if (name) {
        const key = keyOf(name)
        const dupOf = first.get(key)
        if (dupOf !== undefined) err('KhuVuc', r.row, `Trùng tên với dòng ${dupOf}`)
        else first.set(key, r.row)
        pending.push({
          row: r.row,
          op: { name, existingId: areaByKey.get(key)?.id ?? null, classKey }
        })
      }
    }
    for (const p of pending) {
      if (bad('KhuVuc', p.row)) continue
      areaOps.push(p.op)
      if (p.op.existingId) update.areas++
      else create.areas++
    }
  }

  // ---- To ----
  type ToEntry = {
    row: number
    name: string
    deptKey: string
    email: string | null
    teacher: Teacher | null
    leader: boolean
  }
  const toEntries: ToEntry[] = []
  for (const r of parsed.To) {
    const name = clean(r.name)
    if (!name) {
      err('To', r.row, 'Thiếu tên')
      continue
    }
    if (name.length > 100) err('To', r.row, 'Tên tổ tối đa 100 ký tự')
    const mark = keyOf(clean(r.leader))
    if (mark !== '' && mark !== 'x') err('To', r.row, 'Tổ trưởng chỉ nhận dấu "x" hoặc để trống')
    const leader = mark === 'x'
    let email: string | null = null
    let teacher: Teacher | null = null
    if (r.email) {
      const found = findTeacher('To', r.row, r.email)
      if (found) {
        email = found.email
        teacher = found.t
      }
    } else if (leader) {
      err('To', r.row, 'Thiếu email giáo viên')
    }
    toEntries.push({ row: r.row, name, deptKey: keyOf(name), email, teacher, leader })
  }
  const deptDisplay = (key: string, fallback: string): string =>
    deptByKey.get(key)?.name ?? fallback
  {
    const byDept = new Map<string, ToEntry[]>()
    for (const e of toEntries) byDept.set(e.deptKey, [...(byDept.get(e.deptKey) ?? []), e])
    for (const [key, rows] of byDept) {
      const leaders = rows.filter((e) => e.leader)
      if (leaders.length > 1) {
        for (const e of leaders) {
          err('To', e.row, `Tổ "${deptDisplay(key, rows[0]!.name)}" có nhiều hơn một Tổ trưởng`)
        }
      }
    }
    const byTeacher = new Map<string, ToEntry[]>()
    for (const e of toEntries) {
      if (e.teacher) byTeacher.set(e.teacher.id, [...(byTeacher.get(e.teacher.id) ?? []), e])
    }
    for (const rows of byTeacher.values()) {
      if (rows.length < 2) continue
      const depts = new Set(rows.map((e) => e.deptKey))
      if (depts.size > 1) {
        for (const e of rows) err('To', e.row, `Giáo viên ${e.email} xuất hiện ở nhiều Tổ`)
      } else {
        for (const e of rows.slice(1))
          err('To', e.row, `Giáo viên ${e.email} xuất hiện nhiều lần trong Tổ`)
      }
    }
  }
  const validTo = toEntries.filter((e) => !bad('To', e.row))
  const deptKeys = new Map<string, string>() // key → tên dùng khi tạo mới
  for (const e of validTo) if (!deptKeys.has(e.deptKey)) deptKeys.set(e.deptKey, e.name)
  for (const key of deptKeys.keys()) {
    if (deptByKey.has(key)) update.departments++
    else create.departments++
  }
  const memberOps: { teacherId: string; deptKey: string }[] = []
  const leaderOps: { deptKey: string; teacherId: string }[] = []
  const clearLeaderOf: string[] = [] // id Tổ cũ mất trưởng vì GV được chuyển đi
  for (const e of validTo) {
    if (!e.teacher) continue
    const target = deptByKey.get(e.deptKey)
    if (e.leader) leaderOps.push({ deptKey: e.deptKey, teacherId: e.teacher.id })
    if (target && e.teacher.departmentId === target.id) continue
    memberOps.push({ teacherId: e.teacher.id, deptKey: e.deptKey })
    if (e.teacher.departmentId === null) {
      create.members++
    } else {
      update.members++
      moves.push({
        row: e.row,
        teacher: e.teacher.fullName,
        from: e.teacher.departmentName ?? '',
        to: deptDisplay(e.deptKey, e.name)
      })
      const old = deptById.get(e.teacher.departmentId)
      if (old && old.leaderId === e.teacher.id) clearLeaderOf.push(old.id)
    }
  }

  errors.sort(
    (a, b) => SHEET_ORDER.indexOf(a.sheet) - SHEET_ORDER.indexOf(b.sheet) || a.row - b.row
  )
  warnings.sort((a, b) => a.row - b.row)
  moves.sort((a, b) => a.row - b.row)

  const preview: ImportPreviewDto = { create, update, warnings, moves, errors }

  async function apply(tx: Db): Promise<void> {
    // Lớp
    const classIdByKey = new Map<string, string>(classes.map((c) => [keyOf(c.name), c.id]))
    for (const op of classOps) {
      if (op.existingId) {
        if (op.teacherId)
          await tx.class.update({
            where: { id: op.existingId },
            data: { homeroomTeacherId: op.teacherId }
          })
      } else {
        const c = await tx.class.create({
          data: { name: op.name, homeroomTeacherId: op.teacherId }
        })
        classIdByKey.set(op.key, c.id)
      }
    }
    // Tổ & thành viên
    const deptIdByKey = new Map<string, string>(departments.map((d) => [keyOf(d.name), d.id]))
    for (const [key, name] of deptKeys) {
      if (!deptIdByKey.has(key))
        deptIdByKey.set(key, (await tx.department.create({ data: { name } })).id)
    }
    for (const id of clearLeaderOf)
      await tx.department.update({ where: { id }, data: { leaderId: null } })
    for (const m of memberOps) {
      await tx.user.update({
        where: { id: m.teacherId },
        data: { departmentId: deptIdByKey.get(m.deptKey)! }
      })
    }
    for (const l of leaderOps) {
      await tx.department.update({
        where: { id: deptIdByKey.get(l.deptKey)! },
        data: { leaderId: l.teacherId }
      })
    }
    // Phòng
    for (const op of roomOps) {
      const data = {
        kind: op.kind,
        scoringEnabled: op.scoring,
        classId: op.classKey ? classIdByKey.get(op.classKey)! : null
      }
      if (op.existingId) await tx.room.update({ where: { id: op.existingId }, data })
      else await tx.room.create({ data: { name: op.name, ...data } })
    }
    // Khu vực
    for (const op of areaOps) {
      const data = { classId: op.classKey ? classIdByKey.get(op.classKey)! : null }
      if (op.existingId) await tx.area.update({ where: { id: op.existingId }, data })
      else await tx.area.create({ data: { name: op.name, ...data } })
    }
  }

  return { preview, apply }
}

/** Chỉ đọc; không ghi gì. */
export async function planImport(
  prisma: PrismaClient,
  parsed: ParsedImport
): Promise<ImportPreviewDto> {
  return (await buildPlan(prisma, parsed)).preview
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: { code?: string } } | null
  return (
    err?.code === 'P2002' ||
    err?.cause?.code === '23505' ||
    /duplicate key|unique constraint/i.test(err?.message ?? '')
  )
}

/**
 * Lập lại kế hoạch trong một transaction (khóa advisory theo bảng, cùng khóa với service Phòng/Khu vực),
 * còn lỗi ⇒ 400 `import_has_errors`, còn cảnh báo chưa xác nhận ⇒ 409; chỉ khi đó mới ghi.
 * Ghi theo thứ tự Lớp → Tổ/thành viên → Phòng → Khu vực; mọi lỗi giữa chừng hoàn tác toàn bộ.
 */
export async function commitImport(
  prisma: PrismaClient,
  parsed: ParsedImport,
  opts: { acknowledgeWarnings: boolean }
): Promise<ImportPreviewDto> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        for (const k of ['class', 'department', 'room', 'area']) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'name:' + k}))`
        }
        const plan = await buildPlan(tx, parsed)
        const { errors, warnings } = plan.preview
        if (errors.length > 0) {
          throw new HttpError(400, 'import_has_errors', 'File còn lỗi, hãy sửa file rồi tải lại', {
            errors
          })
        }
        if (warnings.length > 0 && !opts.acknowledgeWarnings) {
          throw new HttpError(
            409,
            'warnings_unacknowledged',
            'Hãy kiểm tra các cảnh báo và xác nhận trước khi nhập',
            {
              warnings
            }
          )
        }
        await plan.apply(tx)
        return plan.preview
      },
      { timeout: 60_000, maxWait: 10_000 }
    )
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, 'name_taken', 'Tên đã tồn tại')
    throw e
  }
}
