import {
  IMPORT_KIND_CAP,
  SCORING_TAB_LABEL,
  isValidMaxScore,
  normalizeEmail,
  type ImportCommitDto,
  type ImportKind,
  type ImportPreviewDto,
  type ImportRowIssue,
  type ScoringTab
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { SheetRow } from './sheet'

type Db = Pick<PrismaClient, 'class' | 'room' | 'area' | 'department' | 'user' | 'criterion'>
type RoomKind = 'DORM' | 'FUNCTIONAL'

/** Khóa so khớp tên: không phân biệt hoa thường (JS, gấp được chữ Việt có dấu), gộp dạng Unicode. */
const keyOf = (s: string): string => s.normalize('NFC').trim().toLowerCase()
const clean = (s: string): string => s.normalize('NFC').trim()

type Plan = ImportPreviewDto & { apply: (tx: Db) => Promise<void> }
type Ctx = { db: Db; actor: AuthUser; rows: SheetRow[] }

class Issues {
  errors: ImportRowIssue[] = []
  warnings: ImportRowIssue[] = []
  private errorRows = new Set<number>()
  err(row: number, message: string): void {
    this.errors.push({ row, message })
    this.errorRows.add(row)
  }
  warn(row: number, message: string): void {
    this.warnings.push({ row, message })
  }
  bad(row: number): boolean {
    return this.errorRows.has(row)
  }
  /** Ghi lỗi "Trùng với dòng N" nếu khóa đã gặp ở dòng trước; trả `true` khi trùng. */
  dup(first: Map<string, number>, key: string, row: number): boolean {
    const at = first.get(key)
    if (at === undefined) {
      first.set(key, row)
      return false
    }
    this.err(row, `Trùng với dòng ${at}`)
    return true
  }
}

type Pending<Op> = { row: number; op: Op; isNew: boolean }

function finish<Op>(
  rows: SheetRow[],
  is: Issues,
  pending: Pending<Op>[],
  apply: (tx: Db, ops: Op[]) => Promise<void>
): Plan {
  const valid = pending.filter((p) => !is.bad(p.row))
  return {
    total: rows.length,
    create: valid.filter((p) => p.isNew).length,
    update: valid.filter((p) => !p.isNew).length,
    errors: [...is.errors].sort((a, b) => a.row - b.row),
    warnings: is.warnings.filter((w) => !is.bad(w.row)).sort((a, b) => a.row - b.row),
    apply: (tx) =>
      apply(
        tx,
        valid.map((p) => p.op)
      )
  }
}

type UserRow = {
  id: string
  email: string
  fullName: string
  departmentId: string | null
  departmentName: string | null
  isRedFlag: boolean
  isDisciplineTeacher: boolean
}

/** Người dùng đang hoạt động theo email (đã chuẩn hóa). */
async function loadUsers(
  db: Db,
  role: 'TEACHER' | 'STUDENT',
  rawEmails: string[]
): Promise<Map<string, UserRow>> {
  const emails = [...new Set(rawEmails.filter(Boolean).map(normalizeEmail))]
  if (emails.length === 0) return new Map()
  const rows = await db.user.findMany({
    where: { email: { in: emails }, role, status: 'ACTIVE', deletedAt: null },
    select: {
      id: true,
      email: true,
      fullName: true,
      departmentId: true,
      isRedFlag: true,
      isDisciplineTeacher: true,
      department: { select: { name: true } }
    }
  })
  return new Map(
    rows.map((u) => [
      u.email,
      {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        departmentId: u.departmentId,
        departmentName: u.department?.name ?? null,
        isRedFlag: u.isRedFlag,
        isDisciplineTeacher: u.isDisciplineTeacher
      }
    ])
  )
}

const NO_TEACHER = (email: string) =>
  `Không tìm thấy giáo viên đang hoạt động với email ${normalizeEmail(email)}`
const NO_STUDENT = (email: string) =>
  `Không tìm thấy học sinh đang hoạt động với email ${normalizeEmail(email)}`

const activeClasses = (db: Db) =>
  db.class.findMany({ where: { deletedAt: null }, select: { id: true, name: true } })

// ---------- classes ----------
async function planClasses({ db, rows }: Ctx): Promise<Plan> {
  const is = new Issues()
  const existing = new Map((await activeClasses(db)).map((c) => [keyOf(c.name), c]))
  const teachers = await loadUsers(
    db,
    'TEACHER',
    rows.map((r) => r.cells[1]!)
  )
  type Op = { name: string; existingId: string | null; teacherId: string | null }
  const first = new Map<string, number>()
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const name = clean(r.cells[0]!)
    const email = r.cells[1]!
    let key = ''
    if (!name) is.err(r.row, 'Thiếu tên lớp')
    else {
      if (name.length > 50) is.err(r.row, 'Tên lớp tối đa 50 ký tự')
      key = keyOf(name)
      is.dup(first, key, r.row)
    }
    let teacherId: string | null = null
    if (email) {
      const t = teachers.get(normalizeEmail(email))
      if (!t) is.err(r.row, NO_TEACHER(email))
      else teacherId = t.id
    }
    const cur = key ? existing.get(key) : undefined
    if (cur && !email) {
      is.warn(r.row, `Lớp "${cur.name}" để trống GVCN: sẽ giữ nguyên GVCN hiện tại — kiểm tra lại`)
    }
    if (name)
      pending.push({
        row: r.row,
        isNew: !cur,
        op: { name, existingId: cur?.id ?? null, teacherId }
      })
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      if (op.existingId) {
        if (op.teacherId)
          await tx.class.update({
            where: { id: op.existingId },
            data: { homeroomTeacherId: op.teacherId }
          })
      } else {
        await tx.class.create({ data: { name: op.name, homeroomTeacherId: op.teacherId } })
      }
    }
  })
}

// ---------- departments ----------
async function planDepartments({ db, rows }: Ctx): Promise<Plan> {
  const is = new Issues()
  const departments = await db.department.findMany({
    select: { id: true, name: true, leaderId: true }
  })
  const deptByKey = new Map(departments.map((d) => [keyOf(d.name), d]))
  const deptById = new Map(departments.map((d) => [d.id, d]))
  const teachers = await loadUsers(
    db,
    'TEACHER',
    rows.map((r) => r.cells[1]!)
  )
  type Entry = {
    row: number
    name: string
    deptKey: string
    teacher: UserRow | null
    leader: boolean
  }
  const entries: Entry[] = []
  const first = new Map<string, number>()
  for (const r of rows) {
    const name = clean(r.cells[0]!)
    const email = r.cells[1]!
    if (!name) {
      is.err(r.row, 'Thiếu tên tổ')
      continue
    }
    if (name.length > 100) is.err(r.row, 'Tên tổ tối đa 100 ký tự')
    const mark = keyOf(r.cells[2]!)
    if (mark !== '' && mark !== 'x') is.err(r.row, 'Tổ trưởng chỉ nhận dấu "x" hoặc để trống')
    const leader = mark === 'x'
    let teacher: UserRow | null = null
    if (email) {
      teacher = teachers.get(normalizeEmail(email)) ?? null
      if (!teacher) is.err(r.row, NO_TEACHER(email))
    } else if (leader) {
      is.err(r.row, 'Thiếu email giáo viên')
    }
    is.dup(first, `${keyOf(name)}|${email ? normalizeEmail(email) : ''}`, r.row)
    entries.push({ row: r.row, name, deptKey: keyOf(name), teacher, leader })
  }
  const display = (key: string, fallback: string): string => deptByKey.get(key)?.name ?? fallback
  const byDept = new Map<string, Entry[]>()
  for (const e of entries) byDept.set(e.deptKey, [...(byDept.get(e.deptKey) ?? []), e])
  for (const [key, list] of byDept) {
    const leaders = list.filter((e) => e.leader)
    if (leaders.length > 1)
      for (const e of leaders)
        is.err(e.row, `Tổ "${display(key, list[0]!.name)}" có nhiều hơn một Tổ trưởng`)
  }
  const byTeacher = new Map<string, Entry[]>()
  for (const e of entries)
    if (e.teacher) byTeacher.set(e.teacher.id, [...(byTeacher.get(e.teacher.id) ?? []), e])
  for (const list of byTeacher.values()) {
    if (new Set(list.map((e) => e.deptKey)).size > 1)
      for (const e of list) is.err(e.row, `Giáo viên ${e.teacher!.email} xuất hiện ở nhiều Tổ`)
  }

  type Op = Entry & { deptName: string; moveFromLeaderOf: string | null; addMember: boolean }
  const pending: Pending<Op>[] = []
  for (const e of entries) {
    const target = deptByKey.get(e.deptKey)
    const isMember = !!e.teacher && !!target && e.teacher.departmentId === target.id
    const old = e.teacher?.departmentId ? deptById.get(e.teacher.departmentId) : undefined
    const moving = !!e.teacher && !isMember && !!old
    if (moving)
      is.warn(
        e.row,
        `Giáo viên ${e.teacher!.fullName} sẽ chuyển từ Tổ "${e.teacher!.departmentName}" sang Tổ "${display(e.deptKey, e.name)}"`
      )
    pending.push({
      row: e.row,
      isNew: e.teacher ? !isMember : !target,
      op: {
        ...e,
        deptName: e.name,
        addMember: !!e.teacher && !isMember,
        moveFromLeaderOf: moving && old!.leaderId === e.teacher!.id ? old!.id : null
      }
    })
  }
  return finish(rows, is, pending, async (tx, ops) => {
    const idByKey = new Map(departments.map((d) => [keyOf(d.name), d.id]))
    for (const op of ops) {
      if (!idByKey.has(op.deptKey))
        idByKey.set(op.deptKey, (await tx.department.create({ data: { name: op.deptName } })).id)
    }
    for (const op of ops) {
      if (op.moveFromLeaderOf)
        await tx.department.update({ where: { id: op.moveFromLeaderOf }, data: { leaderId: null } })
    }
    for (const op of ops) {
      if (op.addMember)
        await tx.user.update({
          where: { id: op.teacher!.id },
          data: { departmentId: idByKey.get(op.deptKey)! }
        })
    }
    for (const op of ops) {
      if (op.leader)
        await tx.department.update({
          where: { id: idByKey.get(op.deptKey)! },
          data: { leaderId: op.teacher!.id }
        })
    }
  })
}

// ---------- members (Tổ của người gọi) ----------
export function callerDepartmentId(actor: AuthUser): string {
  const id = actor.leadDepartmentId ?? actor.department?.id ?? null
  if (!id) throw new HttpError(400, 'no_department', 'Bạn chưa thuộc Tổ nào để nhập thành viên')
  return id
}

async function planMembers({ db, actor, rows }: Ctx): Promise<Plan> {
  const is = new Issues()
  const deptId = callerDepartmentId(actor)
  const dept = await db.department.findUnique({
    where: { id: deptId },
    select: { id: true, name: true }
  })
  if (!dept) throw new HttpError(404, 'not_found', 'Không tìm thấy Tổ')
  const isAdmin = capabilitiesOf(actor).manageOrg
  const teachers = await loadUsers(
    db,
    'TEACHER',
    rows.map((r) => r.cells[0]!)
  )
  const first = new Map<string, number>()
  type Op = { teacher: UserRow; add: boolean; clearLeaderOf: string | null }
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const email = r.cells[0]!
    const t = teachers.get(normalizeEmail(email))
    if (!t) is.err(r.row, NO_TEACHER(email))
    is.dup(first, normalizeEmail(email), r.row)
    if (!t) continue
    const member = t.departmentId === dept.id
    let clearLeaderOf: string | null = null
    if (!member && t.departmentId) {
      if (!isAdmin) is.err(r.row, `Giáo viên đang thuộc Tổ "${t.departmentName}"`)
      else {
        is.warn(
          r.row,
          `Giáo viên ${t.fullName} sẽ chuyển từ Tổ "${t.departmentName}" sang Tổ "${dept.name}"`
        )
        clearLeaderOf = t.departmentId
      }
    }
    pending.push({ row: r.row, isNew: !member, op: { teacher: t, add: !member, clearLeaderOf } })
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      if (!op.add) continue
      if (op.clearLeaderOf)
        await tx.department.updateMany({
          where: { id: op.clearLeaderOf, leaderId: op.teacher.id },
          data: { leaderId: null }
        })
      await tx.user.update({ where: { id: op.teacher.id }, data: { departmentId: dept.id } })
    }
  })
}

// ---------- rooms / areas ----------
const ROOM_KIND: Record<string, RoomKind> = {
  '': 'DORM',
  'kí túc': 'DORM',
  'ký túc': 'DORM',
  'phòng ở': 'DORM',
  'chức năng': 'FUNCTIONAL'
}

function classLookup(classes: { id: string; name: string }[]) {
  const byKey = new Map(classes.map((c) => [keyOf(c.name), c.id]))
  return (is: Issues, row: number, raw: string): string | null => {
    const name = clean(raw)
    if (!name) return null
    const id = byKey.get(keyOf(name))
    if (!id) is.err(row, `Không tìm thấy lớp ${name}`)
    return id ?? null
  }
}

async function planRooms({ db, rows }: Ctx): Promise<Plan> {
  const is = new Issues()
  const existing = new Map(
    (await db.room.findMany({ select: { id: true, name: true } })).map((r) => [keyOf(r.name), r.id])
  )
  const findClass = classLookup(await activeClasses(db))
  type Op = {
    name: string
    existingId: string | null
    kind: RoomKind
    scoring: boolean
    classId: string | null
  }
  const first = new Map<string, number>()
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const name = clean(r.cells[0]!)
    if (!name) is.err(r.row, 'Thiếu tên phòng')
    else {
      if (name.length > 100) is.err(r.row, 'Tên phòng tối đa 100 ký tự')
      is.dup(first, keyOf(name), r.row)
    }
    const kind = ROOM_KIND[keyOf(r.cells[1]!)]
    if (!kind) is.err(r.row, 'Loại phải là "Kí túc" hoặc "Chức năng"')
    const classId = findClass(is, r.row, r.cells[2]!)
    const s = keyOf(r.cells[3]!)
    let scoring = true
    if (s === '' || s === 'x' || s === 'có' || s === 'co') scoring = true
    else if (s === 'không' || s === 'khong') scoring = false
    else is.err(r.row, 'Chấm điểm chỉ nhận "x", "Có", "Không" hoặc để trống')
    if (name) {
      const id = existing.get(keyOf(name)) ?? null
      pending.push({
        row: r.row,
        isNew: !id,
        op: { name, existingId: id, kind: kind ?? 'DORM', scoring, classId }
      })
    }
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      const data = { kind: op.kind, scoringEnabled: op.scoring, classId: op.classId }
      if (op.existingId) await tx.room.update({ where: { id: op.existingId }, data })
      else await tx.room.create({ data: { name: op.name, ...data } })
    }
  })
}

async function planAreas({ db, rows }: Ctx): Promise<Plan> {
  const is = new Issues()
  const existing = new Map(
    (await db.area.findMany({ select: { id: true, name: true } })).map((r) => [keyOf(r.name), r.id])
  )
  const findClass = classLookup(await activeClasses(db))
  type Op = { name: string; existingId: string | null; classId: string | null }
  const first = new Map<string, number>()
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const name = clean(r.cells[0]!)
    if (!name) is.err(r.row, 'Thiếu tên khu vực')
    else {
      if (name.length > 100) is.err(r.row, 'Tên khu vực tối đa 100 ký tự')
      is.dup(first, keyOf(name), r.row)
    }
    const classId = findClass(is, r.row, r.cells[1]!)
    if (name) {
      const id = existing.get(keyOf(name)) ?? null
      pending.push({ row: r.row, isNew: !id, op: { name, existingId: id, classId } })
    }
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      if (op.existingId)
        await tx.area.update({ where: { id: op.existingId }, data: { classId: op.classId } })
      else await tx.area.create({ data: { name: op.name, classId: op.classId } })
    }
  })
}

// ---------- criteria ----------
const TAB_BY_LABEL = new Map<string, ScoringTab>(
  (Object.entries(SCORING_TAB_LABEL) as [ScoringTab, string][]).map(([tab, label]) => [
    keyOf(label),
    tab
  ])
)
const BAD_MAX = 'Điểm tối đa phải là bội số của 0.5, trong (0, 100]'

async function planCriteria({ db, rows }: Ctx): Promise<Plan> {
  const is = new Issues()
  const existing = new Map(
    (await db.criterion.findMany({ select: { id: true, tab: true, name: true } })).map((c) => [
      `${c.tab}|${keyOf(c.name)}`,
      c.id
    ])
  )
  type Op = { tab: ScoringTab; name: string; maxScore: number; existingId: string | null }
  const first = new Map<string, number>()
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const tab = TAB_BY_LABEL.get(keyOf(r.cells[0]!))
    if (!tab)
      is.err(
        r.row,
        `Mục chấm phải là ${Object.values(SCORING_TAB_LABEL)
          .map((l) => `"${l}"`)
          .join(', ')
          .replace(/, ([^,]*)$/, ' hoặc $1')}`
      )
    const name = clean(r.cells[1]!)
    if (!name) is.err(r.row, 'Thiếu tên tiêu chí')
    else if (name.length > 100) is.err(r.row, 'Tên tiêu chí tối đa 100 ký tự')
    const rawMax = r.cells[2]!
    let maxScore = 0
    if (!rawMax) is.err(r.row, 'Thiếu điểm tối đa')
    else {
      maxScore = Number(rawMax.replace(',', '.'))
      if (!Number.isFinite(maxScore) || !isValidMaxScore(maxScore)) is.err(r.row, BAD_MAX)
    }
    if (tab && name) {
      const key = `${tab}|${keyOf(name)}`
      is.dup(first, key, r.row)
      const id = existing.get(key) ?? null
      pending.push({ row: r.row, isNew: !id, op: { tab, name, maxScore, existingId: id } })
    }
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      if (op.existingId)
        await tx.criterion.update({ where: { id: op.existingId }, data: { maxScore: op.maxScore } })
      else
        await tx.criterion.create({
          data: { tab: op.tab, name: op.name, maxScore: op.maxScore }
        })
    }
  })
}

// ---------- cờ đỏ / GV nề nếp ----------
function planFlag(role: 'STUDENT' | 'TEACHER', flag: 'isRedFlag' | 'isDisciplineTeacher') {
  return async ({ db, rows }: Ctx): Promise<Plan> => {
    const is = new Issues()
    const users = await loadUsers(
      db,
      role,
      rows.map((r) => r.cells[0]!)
    )
    const first = new Map<string, number>()
    const pending: Pending<UserRow>[] = []
    for (const r of rows) {
      const email = r.cells[0]!
      const u = users.get(normalizeEmail(email))
      if (!u) is.err(r.row, role === 'STUDENT' ? NO_STUDENT(email) : NO_TEACHER(email))
      is.dup(first, normalizeEmail(email), r.row)
      if (u) pending.push({ row: r.row, isNew: !u[flag], op: u })
    }
    return finish(rows, is, pending, async (tx, ops) => {
      const ids = ops.filter((u) => !u[flag]).map((u) => u.id)
      if (ids.length > 0)
        await tx.user.updateMany({ where: { id: { in: ids }, role }, data: { [flag]: true } })
    })
  }
}

const PLANNERS: Record<ImportKind, (ctx: Ctx) => Promise<Plan>> = {
  classes: planClasses,
  departments: planDepartments,
  members: planMembers,
  rooms: planRooms,
  areas: planAreas,
  criteria: planCriteria,
  redFlags: planFlag('STUDENT', 'isRedFlag'),
  disciplineTeachers: planFlag('TEACHER', 'isDisciplineTeacher')
}

/** Khóa advisory theo bảng, cùng khóa với service Phòng/Khu vực. */
const LOCKS: Partial<Record<ImportKind, string[]>> = {
  classes: ['class'],
  departments: ['department'],
  rooms: ['room'],
  areas: ['area'],
  criteria: ['criterion']
}

/** Thiếu quyền ⇒ 403 `forbidden`. Thiếu Tổ (loại `members`) ⇒ 400 `no_department`. */
export function assertImportAllowed(
  kind: ImportKind,
  actor: AuthUser,
  opts: { needDepartment: boolean }
): void {
  if (!capabilitiesOf(actor)[IMPORT_KIND_CAP[kind]]) {
    throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
  }
  if (opts.needDepartment && kind === 'members') callerDepartmentId(actor)
}

/** Chỉ đọc; không ghi gì. */
export async function previewImport(
  prisma: PrismaClient,
  kind: ImportKind,
  actor: AuthUser,
  rows: SheetRow[]
): Promise<ImportPreviewDto> {
  const { apply: _apply, ...dto } = await PLANNERS[kind]({ db: prisma, actor, rows })
  return dto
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
 * Lập lại kế hoạch trong một transaction (khóa advisory theo bảng); còn lỗi ⇒ 400 `import_has_errors`,
 * còn cảnh báo chưa xác nhận ⇒ 400 `import_needs_ack`; chỉ khi đó mới ghi. Mọi lỗi giữa chừng hoàn tác toàn bộ.
 */
export async function commitImport(
  prisma: PrismaClient,
  kind: ImportKind,
  actor: AuthUser,
  rows: SheetRow[],
  opts: { acknowledgeWarnings: boolean }
): Promise<ImportCommitDto> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        for (const k of LOCKS[kind] ?? []) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'name:' + k}))`
        }
        const plan = await PLANNERS[kind]({ db: tx, actor, rows })
        if (plan.errors.length > 0) {
          throw new HttpError(400, 'import_has_errors', 'File còn lỗi, hãy sửa file rồi tải lại', {
            errors: plan.errors
          })
        }
        if (plan.warnings.length > 0 && !opts.acknowledgeWarnings) {
          throw new HttpError(
            400,
            'import_needs_ack',
            'Hãy kiểm tra các cảnh báo và xác nhận trước khi nhập',
            { warnings: plan.warnings }
          )
        }
        await plan.apply(tx)
        return { create: plan.create, update: plan.update }
      },
      { timeout: 60_000, maxWait: 10_000 }
    )
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, 'name_taken', 'Tên đã tồn tại')
    throw e
  }
}
