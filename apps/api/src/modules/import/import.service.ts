import {
  ETHNICITIES,
  IMPORT_KIND_CAP,
  NATIONAL_ID_RE,
  PHONE_RE,
  isStudentBirthDate,
  isValidLevelPoints,
  isValidMaxScore,
  normalizeEmail,
  parseVnDate,
  vnDayKey,
  Role,
  TEACHER_ROLES,
  type ImportCommitDto,
  type ImportKind,
  type ImportPreviewDto,
  type ImportRowIssue
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { SheetRow } from './sheet'
import type { Clock } from '../../lib/clock'
import type { Notifier } from '../push/notifier'
import { recordOrgEvents } from '../staff-eval/org-events'
import { applyMemberProfile, deptChangeText, type DeptChange } from '../staff-eval/snapshots'

type Db = Pick<
  PrismaClient,
  | 'class'
  | 'user'
  | 'scoringCategory'
  | 'scoringTarget'
  | 'criterion'
  | 'deductionLevel'
  | 'studentProfile'
  | 'staffProfile'
  | 'staffEvaluation'
  | 'department'
  | 'jobPosition'
>

/** Khóa so khớp tên: không phân biệt hoa thường (JS, gấp được chữ Việt có dấu), gộp dạng Unicode. */
const keyOf = (s: string): string => s.normalize('NFC').trim().toLowerCase()
const clean = (s: string): string => s.normalize('NFC').trim()

type Plan = ImportPreviewDto & {
  apply: (tx: Db) => Promise<void>
  /** Chạy sau khi giao dịch đã ghi xong (ghi nhật ký, báo Hiệu trưởng). */
  after?: () => Promise<void>
}
type Ctx = {
  db: Db
  actor: AuthUser
  rows: SheetRow[]
  categoryId?: string
  classId?: string
  hooks?: ImportHooks
}

export type ImportHooks = { prisma: PrismaClient; clock: Clock; notifier: Notifier }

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
  isRedFlag: boolean
  isDisciplineTeacher: boolean
}

/** Người dùng đang hoạt động theo email (đã chuẩn hóa). */
async function loadUsers(
  db: Db,
  roles: Role[],
  rawEmails: string[]
): Promise<Map<string, UserRow>> {
  const emails = [...new Set(rawEmails.filter(Boolean).map(normalizeEmail))]
  if (emails.length === 0) return new Map()
  const rows = await db.user.findMany({
    where: { email: { in: emails }, role: { in: roles }, status: 'ACTIVE', deletedAt: null },
    select: {
      id: true,
      email: true,
      fullName: true,
      isRedFlag: true,
      isDisciplineTeacher: true
    }
  })
  return new Map(
    rows.map((u) => [
      u.email,
      {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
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
  // GVCN của lớp phải có vai trò Giáo viên chủ nhiệm (D-105).
  const teachers = await loadUsers(
    db,
    ['HOMEROOM_TEACHER'],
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
      if (!t) {
        is.err(
          r.row,
          `Không tìm thấy giáo viên chủ nhiệm đang hoạt động với email ${normalizeEmail(email)} (tài khoản phải có vai trò Giáo viên chủ nhiệm)`
        )
      } else teacherId = t.id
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

// ---------- targets / criteria (theo ?categoryId=) ----------
async function loadCategory(db: Db, categoryId: string | undefined) {
  if (!categoryId) {
    throw new HttpError(400, 'category_required', 'Hãy chọn nội dung chấm cần nhập')
  }
  const c = await db.scoringCategory.findFirst({
    where: { id: categoryId, deletedAt: null },
    select: { id: true, targetKind: true }
  })
  if (!c) throw new HttpError(404, 'not_found', 'Không tìm thấy nội dung chấm')
  return c
}

/** Số theo kiểu Việt hoặc quốc tế ("7,5" / "7.5"); không hợp lệ ⇒ null. */
function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

async function planTargets({ db, rows, categoryId }: Ctx): Promise<Plan> {
  const cat = await loadCategory(db, categoryId)
  if (cat.targetKind !== 'CUSTOM') {
    throw new HttpError(
      400,
      'category_is_class',
      'Nội dung chấm theo lớp không có danh sách đối tượng'
    )
  }
  const is = new Issues()
  const existing = new Map(
    (
      await db.scoringTarget.findMany({
        where: { categoryId: cat.id, deletedAt: null },
        select: { id: true, name: true }
      })
    ).map((t) => [keyOf(t.name), t])
  )
  const classes = new Map((await activeClasses(db)).map((c) => [keyOf(c.name), c]))
  type Op = { name: string; existingId: string | null; classId: string | null; enabled: boolean }
  const first = new Map<string, number>()
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const name = clean(r.cells[0]!)
    const className = clean(r.cells[1]!)
    const mark = keyOf(r.cells[2]!)
    let key = ''
    if (!name) is.err(r.row, 'Thiếu tên đối tượng')
    else {
      if (name.length > 100) is.err(r.row, 'Tên đối tượng tối đa 100 ký tự')
      key = keyOf(name)
      is.dup(first, key, r.row)
    }
    let classId: string | null = null
    if (className) {
      const c = classes.get(keyOf(className))
      if (!c) is.err(r.row, `Không tìm thấy lớp ${className}`)
      else classId = c.id
    }
    let enabled = true
    if (['', 'x', 'có', 'co'].includes(mark)) enabled = true
    else if (['không', 'khong'].includes(mark)) enabled = false
    else is.err(r.row, 'Chấm chỉ nhận "x", "Có", "Không" hoặc để trống')
    const cur = key ? existing.get(key) : undefined
    if (name) {
      pending.push({
        row: r.row,
        isNew: !cur,
        op: { name, existingId: cur?.id ?? null, classId, enabled }
      })
    }
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      if (op.existingId) {
        await tx.scoringTarget.update({
          where: { id: op.existingId },
          data: { scoringEnabled: op.enabled, ...(op.classId ? { classId: op.classId } : {}) }
        })
      } else {
        await tx.scoringTarget.create({
          data: {
            categoryId: cat.id,
            name: op.name,
            classId: op.classId,
            scoringEnabled: op.enabled
          }
        })
      }
    }
  })
}

async function planCriteria({ db, rows, categoryId }: Ctx): Promise<Plan> {
  const cat = await loadCategory(db, categoryId)
  const is = new Issues()
  const existing = new Map(
    (
      await db.criterion.findMany({
        where: { categoryId: cat.id, deletedAt: null },
        select: { id: true, name: true }
      })
    ).map((c) => [keyOf(c.name), c])
  )
  type Level = { code: string | null; description: string; points: number; unit: string | null }
  type Group = { row: number; name: string; max: number | null; levels: Level[]; bad: boolean }
  const groups = new Map<string, Group>()
  const levelKeys = new Map<string, number>()
  for (const r of rows) {
    const name = clean(r.cells[0]!)
    if (!name) {
      is.err(r.row, 'Thiếu tên tiêu chí')
      continue
    }
    if (name.length > 200) is.err(r.row, 'Tên tiêu chí tối đa 200 ký tự')
    const key = keyOf(name)
    let g = groups.get(key)
    if (!g) {
      g = { row: r.row, name, max: null, levels: [], bad: false }
      groups.set(key, g)
    }
    const maxText = r.cells[1]!
    const max = maxText ? parseNum(maxText) : null
    if (!maxText) is.err(r.row, 'Thiếu điểm tối đa')
    else if (max === null || !isValidMaxScore(max)) {
      is.err(r.row, 'Điểm tối đa phải là bội số của 0,25, lớn hơn 0 và không quá 100')
    } else if (g.max === null) g.max = max
    else if (g.max !== max) is.err(r.row, 'Điểm tối đa khác với các dòng cùng tiêu chí')
    const code = clean(r.cells[2]!)
    const desc = clean(r.cells[3]!)
    const ptsText = r.cells[4]!
    const unit = clean(r.cells[5]!)
    if (!code && !desc && !ptsText && !unit) continue
    if (code.length > 10) is.err(r.row, 'Mã mức tối đa 10 ký tự')
    if (!desc) is.err(r.row, 'Thiếu nội dung vi phạm')
    else if (desc.length > 500) is.err(r.row, 'Nội dung vi phạm tối đa 500 ký tự')
    if (unit.length > 20) is.err(r.row, 'Đơn vị tối đa 20 ký tự')
    const pts = ptsText ? parseNum(ptsText) : null
    if (!ptsText) is.err(r.row, 'Thiếu điểm trừ')
    else if (pts === null || !isValidLevelPoints(pts)) {
      is.err(r.row, 'Điểm trừ phải là bội số của 0,25, lớn hơn 0 và không quá 100')
    }
    if (code) is.dup(levelKeys, `${key}|${keyOf(code)}`, r.row)
    if (desc && pts !== null)
      g.levels.push({ code: code || null, description: desc, points: pts, unit: unit || null })
  }
  const pending: Pending<{ g: Group; existingId: string | null }>[] = []
  for (const [key, g] of groups) {
    if (g.max === null || g.levels.length > 30) {
      if (g.levels.length > 30) is.err(g.row, 'Mỗi tiêu chí tối đa 30 mức')
      continue
    }
    const cur = existing.get(key)
    pending.push({ row: g.row, isNew: !cur, op: { g, existingId: cur?.id ?? null } })
  }
  return finish(rows, is, pending, async (tx, ops) => {
    const agg = await tx.criterion.aggregate({
      where: { categoryId: cat.id },
      _max: { sortOrder: true }
    })
    let next = (agg._max.sortOrder ?? -1) + 1
    for (const { g, existingId } of ops) {
      const levels = g.levels.map((l, i) => ({ ...l, sortOrder: i }))
      if (existingId) {
        // Giữ id mức đã có (form chấm đang mở còn tham chiếu): khớp theo mã, không mã thì theo nội dung.
        const lvKey = (l: { code: string | null; description: string }) =>
          l.code ? `c:${keyOf(l.code)}` : `d:${keyOf(l.description)}`
        const current = await tx.deductionLevel.findMany({ where: { criterionId: existingId } })
        const pool = new Map<string, string[]>()
        for (const c of current) {
          const k = lvKey(c)
          pool.set(k, [...(pool.get(k) ?? []), c.id])
        }
        const matched = levels.map((l) => pool.get(lvKey(l))?.shift() ?? null)
        const keep = new Set(matched.filter((m): m is string => m !== null))
        await tx.deductionLevel.deleteMany({
          where: { criterionId: existingId, id: { notIn: [...keep] } }
        })
        await tx.criterion.update({ where: { id: existingId }, data: { maxScore: g.max! } })
        for (const [i, l] of levels.entries()) {
          const id = matched[i]
          if (id) await tx.deductionLevel.update({ where: { id }, data: l })
          else await tx.deductionLevel.create({ data: { ...l, criterionId: existingId } })
        }
      } else {
        await tx.criterion.create({
          data: {
            categoryId: cat.id,
            name: g.name,
            maxScore: g.max!,
            sortOrder: next++,
            levels: { create: levels }
          }
        })
      }
    }
  })
}

// ---------- cờ đỏ / GV nề nếp ----------
function planFlag(roles: Role[], flag: 'isRedFlag' | 'isDisciplineTeacher') {
  return async ({ db, rows }: Ctx): Promise<Plan> => {
    const is = new Issues()
    const users = await loadUsers(
      db,
      roles,
      rows.map((r) => r.cells[0]!)
    )
    const first = new Map<string, number>()
    const pending: Pending<UserRow>[] = []
    for (const r of rows) {
      const email = r.cells[0]!
      const u = users.get(normalizeEmail(email))
      if (!u) is.err(r.row, roles.includes('STUDENT') ? NO_STUDENT(email) : NO_TEACHER(email))
      is.dup(first, normalizeEmail(email), r.row)
      if (u) pending.push({ row: r.row, isNew: !u[flag], op: u })
    }
    return finish(rows, is, pending, async (tx, ops) => {
      const ids = ops.filter((u) => !u[flag]).map((u) => u.id)
      if (ids.length > 0)
        await tx.user.updateMany({
          where: { id: { in: ids }, role: { in: roles } },
          data: { [flag]: true }
        })
    })
  }
}

// ---------- hồ sơ học sinh (theo ?classId=) ----------
/** Ô số của Excel có thể mất số 0 đầu: bù lại khi thiếu đúng một chữ số. */
function restoreZero(s: string, len: number): string {
  return /^\d+$/.test(s) && s.length === len - 1 ? `0${s}` : s
}

/** `dd/mm/yyyy`, `yyyy-mm-dd` hoặc ISO (ô ngày của Excel) ⇒ `YYYY-MM-DD`; không hợp lệ ⇒ null. */
function parseDob(s: string): string | null {
  const iso = /^(\d{4}-\d{2}-\d{2})(T.*)?$/.exec(s)
  return iso ? (parseVnDate(isoToVn(iso[1]!)) ?? null) : parseVnDate(s)
}
const isoToVn = (k: string): string => `${k.slice(8, 10)}/${k.slice(5, 7)}/${k.slice(0, 4)}`

async function planStudentProfiles({ db, actor, rows, classId }: Ctx): Promise<Plan> {
  if (!classId) throw new HttpError(400, 'class_required', 'Hãy chọn lớp cần nhập hồ sơ')
  const cls = await db.class.findFirst({
    where: { id: classId, deletedAt: null },
    select: { id: true }
  })
  if (!cls) throw new HttpError(404, 'not_found', 'Không tìm thấy lớp')
  const caps = capabilitiesOf(actor)
  if (!caps.isAdmin && !actor.homeroomClassIds.includes(classId)) {
    throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
  }
  const is = new Issues()
  const emails = [...new Set(rows.map((r) => normalizeEmail(r.cells[0]!)).filter(Boolean))]
  const students = await db.user.findMany({
    where: { email: { in: emails }, role: 'STUDENT', status: 'ACTIVE', deletedAt: null },
    select: { id: true, email: true, classId: true, studentProfile: { select: { userId: true } } }
  })
  const byEmail = new Map(students.map((s) => [s.email, s]))
  const ethnic = new Map(ETHNICITIES.map((e) => [keyOf(e), e]))
  const ids = [...new Set(rows.map((r) => restoreZero(r.cells[4]!, 12)).filter(Boolean))]
  const owners = await db.studentProfile.findMany({
    where: { nationalId: { in: ids } },
    select: { userId: true, nationalId: true }
  })
  const ownerOf = new Map(owners.map((o) => [o.nationalId, o.userId]))
  type Op = {
    userId: string
    data: {
      gender: 'MALE' | 'FEMALE'
      dateOfBirth: Date
      ethnicity: string
      nationalId: string
      phone: string | null
      parentPhone: string
    }
  }
  const firstEmail = new Map<string, number>()
  const firstId = new Map<string, number>()
  const pending: Pending<Op>[] = []
  const today = vnDayKey(new Date())
  for (const r of rows) {
    const [rawEmail, rawGender, rawDob, rawEthnic, rawId, rawPhone, rawParent] = r.cells as [
      string,
      string,
      string,
      string,
      string,
      string,
      string
    ]
    const email = normalizeEmail(rawEmail)
    let student: (typeof students)[number] | undefined
    if (!email) is.err(r.row, 'Thiếu email học sinh')
    else {
      student = byEmail.get(email)
      if (!student) is.err(r.row, NO_STUDENT(email))
      else if (student.classId !== classId) {
        is.err(r.row, `Học sinh ${email} không thuộc lớp này`)
        student = undefined
      }
      is.dup(firstEmail, email, r.row)
    }
    const g = keyOf(rawGender)
    const gender = g === 'nam' ? 'MALE' : g === 'nữ' || g === 'nu' ? 'FEMALE' : null
    if (!gender) is.err(r.row, 'Giới tính phải là Nam hoặc Nữ')
    const dobKey = parseDob(rawDob)
    if (!dobKey) is.err(r.row, 'Ngày sinh không hợp lệ (định dạng dd/mm/yyyy)')
    else if (!isStudentBirthDate(dobKey, today)) is.err(r.row, 'Tuổi học sinh phải từ 9 đến 22')
    const ethnicity = ethnic.get(keyOf(rawEthnic))
    if (!ethnicity) is.err(r.row, 'Dân tộc không hợp lệ')
    const nationalId = restoreZero(rawId, 12)
    if (!NATIONAL_ID_RE.test(nationalId)) is.err(r.row, 'Số CCCD phải gồm đúng 12 chữ số')
    else {
      const owner = ownerOf.get(nationalId)
      if (owner && owner !== student?.id) is.err(r.row, 'Số CCCD đã được dùng cho học sinh khác')
      is.dup(firstId, nationalId, r.row)
    }
    const phone = restoreZero(rawPhone, 10)
    if (phone && !PHONE_RE.test(phone))
      is.err(r.row, 'SĐT học sinh phải gồm 10 chữ số, bắt đầu bằng 0')
    const parentPhone = restoreZero(rawParent, 10)
    if (!PHONE_RE.test(parentPhone)) {
      is.err(r.row, 'SĐT phụ huynh phải gồm 10 chữ số, bắt đầu bằng 0')
    }
    if (student && gender && dobKey && ethnicity) {
      pending.push({
        row: r.row,
        isNew: !student.studentProfile,
        op: {
          userId: student.id,
          data: {
            gender,
            dateOfBirth: new Date(`${dobKey}T00:00:00.000Z`),
            ethnicity,
            nationalId,
            phone: phone || null,
            parentPhone
          }
        }
      })
    }
  }
  return finish(rows, is, pending, async (tx, ops) => {
    for (const op of ops) {
      await tx.studentProfile.upsert({
        where: { userId: op.userId },
        create: { userId: op.userId, ...op.data },
        update: op.data
      })
    }
  })
}

// ---------- staffMembers (Đánh giá nhân sự: tổ, vị trí, hợp đồng) ----------
async function planStaffMembers({ db, rows, actor, hooks }: Ctx): Promise<Plan> {
  const is = new Issues()
  const nonStudent = Object.values(Role).filter((r) => r !== Role.STUDENT)
  const users = await loadUsers(
    db,
    nonStudent,
    rows.map((r) => r.cells[0]!)
  )
  const [departments, positions] = await Promise.all([
    db.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }),
    db.jobPosition.findMany({ where: { deletedAt: null }, select: { id: true, name: true } })
  ])
  const deptByName = new Map(departments.map((d) => [keyOf(d.name), d.id]))
  const posByName = new Map(positions.map((p) => [keyOf(p.name), p.id]))
  const profiles = await db.staffProfile.findMany({
    where: { userId: { in: [...users.values()].map((u) => u.id) } },
    select: { userId: true }
  })
  const hasProfile = new Set(profiles.map((p) => p.userId))
  type Op = {
    userId: string
    departmentId?: string
    positionId?: string
    isContract?: boolean
  }
  const first = new Map<string, number>()
  const pending: Pending<Op>[] = []
  for (const r of rows) {
    const [rawEmail, rawDept, rawPos, rawMark] = r.cells as [string, string, string, string]
    const email = normalizeEmail(rawEmail)
    let user: UserRow | undefined
    if (!email) is.err(r.row, 'Thiếu email')
    else {
      user = users.get(email)
      if (!user) {
        is.err(
          r.row,
          `Không tìm thấy người đang hoạt động (không phải học sinh) với email ${email}`
        )
      }
      is.dup(first, email, r.row)
    }
    const op: Op = { userId: user?.id ?? '' }
    const dept = clean(rawDept)
    if (dept) {
      const id = deptByName.get(keyOf(dept))
      if (!id) is.err(r.row, `Không tìm thấy tổ "${dept}"`)
      else op.departmentId = id
    }
    const pos = clean(rawPos)
    if (pos) {
      const id = posByName.get(keyOf(pos))
      if (!id) is.err(r.row, `Không tìm thấy vị trí "${pos}"`)
      else op.positionId = id
    }
    const mark = keyOf(rawMark)
    if (['x', 'có', 'co'].includes(mark)) op.isContract = true
    else if (['không', 'khong'].includes(mark)) op.isContract = false
    else if (mark) is.err(r.row, 'Hợp đồng chỉ nhận "x", "Có", "Không" hoặc để trống')
    if (user) pending.push({ row: r.row, isNew: !hasProfile.has(user.id), op })
  }
  const changes: DeptChange[] = []
  const plan = finish(rows, is, pending, async (tx, ops) => {
    const now = hooks?.clock.now() ?? new Date()
    for (const { userId, ...data } of ops) {
      // Cùng một hàm với màn Cấu hình: cập nhật bản chụp phiếu DRAFT chưa có SELF.
      const change = await applyMemberProfile(tx as never, userId, data, now)
      if (change) changes.push(change)
    }
  })
  return {
    ...plan,
    after: async () => {
      if (!hooks || changes.length === 0) return
      const texts = changes.map(deptChangeText)
      await recordOrgEvents(
        hooks,
        actor,
        'member',
        texts,
        texts.length === 1 ? texts[0]! : `Nhập Excel: đổi tổ cho ${texts.length} người`
      )
    }
  }
}

const PLANNERS: Record<ImportKind, (ctx: Ctx) => Promise<Plan>> = {
  classes: planClasses,
  targets: planTargets,
  criteria: planCriteria,
  redFlags: planFlag(['STUDENT'], 'isRedFlag'),
  disciplineTeachers: planFlag([...TEACHER_ROLES], 'isDisciplineTeacher'),
  studentProfiles: planStudentProfiles,
  staffMembers: planStaffMembers
}

/** Khóa advisory theo bảng, cùng khóa với service Phòng/Khu vực. */
const LOCKS: Partial<Record<ImportKind, string[]>> = {
  classes: ['class'],
  targets: ['scoringTarget'],
  criteria: ['criterion']
}

/** Thiếu quyền ⇒ 403 `forbidden`. */
export function assertImportAllowed(kind: ImportKind, actor: AuthUser): void {
  if (!capabilitiesOf(actor)[IMPORT_KIND_CAP[kind]]) {
    throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
  }
}

/** Chỉ đọc; không ghi gì. */
export async function previewImport(
  prisma: PrismaClient,
  kind: ImportKind,
  actor: AuthUser,
  rows: SheetRow[],
  categoryId?: string,
  classId?: string
): Promise<ImportPreviewDto> {
  const { apply: _apply, ...dto } = await PLANNERS[kind]({
    db: prisma,
    actor,
    rows,
    categoryId,
    classId
  })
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
  opts: {
    acknowledgeWarnings: boolean
    categoryId?: string
    classId?: string
    hooks?: ImportHooks
  }
): Promise<ImportCommitDto> {
  let after: (() => Promise<void>) | undefined
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        for (const k of LOCKS[kind] ?? []) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'name:' + k}))`
        }
        const plan = await PLANNERS[kind]({
          db: tx,
          actor,
          rows,
          categoryId: opts.categoryId,
          classId: opts.classId,
          hooks: opts.hooks
        })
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
        after = plan.after
        return { create: plan.create, update: plan.update }
      },
      { timeout: 60_000, maxWait: 10_000 }
    )
    await after?.()
    return result
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, 'name_taken', 'Tên đã tồn tại')
    throw e
  }
}
