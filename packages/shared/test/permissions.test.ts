import { describe, expect, it } from 'vitest'
import type { Role } from '../src/enums'
import { computeCapabilities, summaryScopeOf } from '../src/permissions'

const base = {
  isRedFlag: false,
  isDisciplineTeacher: false,
  homeroomClassIds: [],
  monitorClassId: null
}
type In = Parameters<typeof computeCapabilities>[0]
const caps = (o: Partial<In> & { role: Role }) => computeCapabilities({ ...base, ...o })

describe('computeCapabilities', () => {
  it('học sinh', () => {
    expect(caps({ role: 'STUDENT' })).toMatchObject({
      score: false,
      viewAppeals: false,
      handleAppeals: false,
      submitAppeals: false,
      viewDisciplineSummary: true,
      editAnyScore: false,
      manageCriteria: false,
      manageRedFlags: false,
      manageDisciplineTeachers: false,
      viewAcademics: true,
      viewLeave: true,
      requestLeave: true,
      requestLeaveForClassmates: false,
      approveLeave: false,
      confirmGate: false
    })
  })
  it('cờ đỏ chấm điểm và xem đề nghị, không xử lý', () => {
    expect(caps({ role: 'STUDENT', isRedFlag: true })).toMatchObject({
      score: true,
      viewAppeals: true,
      handleAppeals: false,
      submitAppeals: false,
      editAnyScore: false,
      manageRedFlags: false
    })
  })
  it('lớp trưởng gửi đề nghị, không xử lý', () => {
    expect(caps({ role: 'STUDENT', monitorClassId: 'c1' })).toMatchObject({
      submitAppeals: true,
      handleAppeals: false,
      score: false
    })
  })
  it('giáo viên thường không chấm, không duyệt', () => {
    expect(caps({ role: 'TEACHER' })).toMatchObject({
      score: false,
      viewAppeals: false,
      handleAppeals: false,
      submitAppeals: false,
      viewDisciplineSummary: true,
      editAnyScore: false,
      manageAcademics: true,
      viewLeave: false,
      approveLeave: false,
      confirmGate: false,
      approveUsers: false,
      requestLeave: false
    })
  })
  it('GVCN duyệt HS, đổi lớp và gửi đề nghị, không chấm', () => {
    expect(caps({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'] })).toMatchObject({
      approveUsers: true,
      submitAppeals: true,
      score: false,
      viewAppeals: false,
      handleAppeals: false,
      manageOrg: false
    })
  })
  it('GV nề nếp: chấm, xử lý đề nghị, sửa mọi điểm, tiêu chí, Cờ đỏ — không quản GV nề nếp', () => {
    expect(caps({ role: 'TEACHER', isDisciplineTeacher: true })).toMatchObject({
      score: true,
      viewAppeals: true,
      handleAppeals: true,
      editAnyScore: true,
      manageCriteria: true,
      manageRedFlags: true,
      manageDisciplineTeachers: false,
      viewDisciplineSummary: true,
      submitAppeals: false
    })
    expect(
      caps({ role: 'HOMEROOM_TEACHER', isDisciplineTeacher: true, homeroomClassIds: ['c1'] })
    ).toMatchObject({ submitAppeals: true, viewAppeals: true, handleAppeals: true })
  })
  it('cờ nề nếp vô nghĩa với vai trò khác GV', () => {
    expect(caps({ role: 'STUDENT', isDisciplineTeacher: true })).toMatchObject({
      viewAppeals: false,
      handleAppeals: false,
      score: false,
      editAnyScore: false
    })
    expect(caps({ role: 'PRINCIPAL', isDisciplineTeacher: true })).toMatchObject({
      handleAppeals: false,
      score: false
    })
  })
  it('lớp trưởng được xin ra ngoài hộ bạn, HS thường thì không', () => {
    expect(caps({ role: 'STUDENT', monitorClassId: 'c1' }).requestLeaveForClassmates).toBe(true)
    expect(caps({ role: 'STUDENT' }).requestLeaveForClassmates).toBe(false)
  })
  it('GVCN: xem/duyệt/xác nhận cổng, không tự xin ra', () => {
    expect(caps({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'] })).toMatchObject({
      viewLeave: true,
      approveLeave: true,
      confirmGate: true,
      requestLeave: false
    })
  })
  it('quản lý (Hiệu trưởng/Hiệu phó) không chấm, không xử lý, không sửa điểm', () => {
    for (const role of ['PRINCIPAL', 'VICE_PRINCIPAL'] as const) {
      expect(caps({ role })).toMatchObject({
        isAdmin: true,
        manageOrg: true,
        approveUsers: true,
        viewLeave: true,
        approveLeave: true,
        confirmGate: true,
        requestLeave: false,
        score: false,
        viewAppeals: false,
        handleAppeals: false,
        submitAppeals: false,
        editAnyScore: false,
        manageCriteria: true,
        manageRedFlags: true,
        manageDisciplineTeachers: true,
        viewDisciplineSummary: true
      })
    }
  })
  it('ADMIN: sửa mọi điểm, quản lý nhân sự; không chấm, không xử lý đề nghị', () => {
    expect(caps({ role: 'ADMIN' })).toMatchObject({
      isAdmin: true,
      score: false,
      handleAppeals: false,
      viewAppeals: false,
      editAnyScore: true,
      manageDisciplineTeachers: true,
      manageCriteria: true,
      manageRedFlags: true
    })
  })
  it('Bảo vệ chỉ có viewLeave + confirmGate, bất kể cờ khác', () => {
    const c = caps({
      role: 'GUARD',
      isRedFlag: true,
      isDisciplineTeacher: true,
      homeroomClassIds: ['c1'],
      monitorClassId: 'c1'
    })
    expect(
      Object.entries(c)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .sort()
    ).toEqual(['confirmGate', 'viewLeave'])
    expect(c.viewDisciplineSummary).toBe(false)
  })
  it('đúng 24 khóa capability', () => {
    expect(Object.keys(caps({ role: 'STUDENT' })).sort()).toEqual(
      [
        'isAdmin',
        'score',
        'handleAppeals',
        'submitAppeals',
        'viewAppeals',
        'viewDisciplineSummary',
        'editAnyScore',
        'manageCriteria',
        'manageRedFlags',
        'manageDisciplineTeachers',
        'approveUsers',
        'manageOrg',
        'manageAcademics',
        'viewAcademics',
        'viewLeave',
        'requestLeave',
        'requestLeaveForClassmates',
        'approveLeave',
        'confirmGate',
        'viewStudentProfiles',
        'selfEvaluate',
        'reviewStaff',
        'approveStaffEval',
        'manageStaffEvalConfig'
      ].sort()
    )
  })
})

describe('Nhân viên (STAFF, D-125)', () => {
  it('chỉ đọc Thông báo/Thời khóa biểu: không nề nếp, không ra vào cổng, không hồ sơ học sinh', () => {
    const c = caps({ role: 'STAFF' })
    expect(
      Object.entries(c)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .sort()
    ).toEqual(['viewAcademics'])
    expect(summaryScopeOf({ ...base, classId: null, role: 'STAFF' })).toEqual({ kind: 'NONE' })
  })
  it('có hồ sơ nhân sự thì được tự đánh giá', () => {
    const staffEval = { hasProfile: true, leadsDepartment: false, overseesDepartment: false }
    expect(caps({ role: 'STAFF', staffEval })).toMatchObject({
      selfEvaluate: true,
      reviewStaff: false,
      viewDisciplineSummary: false,
      confirmGate: false,
      manageAcademics: false
    })
  })
})

describe('quyền đánh giá nhân sự (D-125)', () => {
  const none = { hasProfile: false, leadsDepartment: false, overseesDepartment: false }
  const se = (o: Partial<typeof none>) => ({ ...none, ...o })
  const roles: Role[] = [
    'STUDENT',
    'TEACHER',
    'HOMEROOM_TEACHER',
    'VICE_PRINCIPAL',
    'PRINCIPAL',
    'ADMIN',
    'GUARD',
    'STAFF'
  ]
  const pick = (c: ReturnType<typeof caps>) => ({
    selfEvaluate: c.selfEvaluate,
    reviewStaff: c.reviewStaff,
    approveStaffEval: c.approveStaffEval,
    manageStaffEvalConfig: c.manageStaffEvalConfig
  })

  it('không có hồ sơ và không làm trưởng/phụ trách tổ: chỉ Hiệu trưởng review/duyệt, quản lý cấu hình', () => {
    const got = Object.fromEntries(roles.map((r) => [r, pick(caps({ role: r }))]))
    expect(got).toEqual({
      STUDENT: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: false
      },
      TEACHER: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: false
      },
      HOMEROOM_TEACHER: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: false
      },
      VICE_PRINCIPAL: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: true
      },
      PRINCIPAL: {
        selfEvaluate: false,
        reviewStaff: true,
        approveStaffEval: true,
        manageStaffEvalConfig: true
      },
      ADMIN: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: true
      },
      GUARD: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: false
      },
      STAFF: {
        selfEvaluate: false,
        reviewStaff: false,
        approveStaffEval: false,
        manageStaffEvalConfig: false
      }
    })
  })

  it('có hồ sơ: mọi vai trò trừ học sinh tự đánh giá được', () => {
    for (const r of roles) {
      expect(caps({ role: r, staffEval: se({ hasProfile: true }) }).selfEvaluate).toBe(
        r !== 'STUDENT'
      )
    }
  })

  it('trưởng tổ review được (trừ học sinh); không duyệt, không cấu hình', () => {
    for (const r of roles) {
      const c = caps({ role: r, staffEval: se({ leadsDepartment: true }) })
      expect(c.reviewStaff).toBe(r !== 'STUDENT')
    }
    expect(caps({ role: 'TEACHER', staffEval: se({ leadsDepartment: true }) })).toMatchObject({
      approveStaffEval: false,
      manageStaffEvalConfig: false
    })
  })

  it('phụ trách tổ chỉ có nghĩa với Phó hiệu trưởng (và Hiệu trưởng vốn đã có)', () => {
    for (const r of roles) {
      const c = caps({ role: r, staffEval: se({ overseesDepartment: true }) })
      expect(c.reviewStaff).toBe(r === 'VICE_PRINCIPAL' || r === 'PRINCIPAL')
    }
  })
})

describe('summaryScopeOf (D-80)', () => {
  const s = (o: Partial<In> & { role: Role; classId?: string | null }) =>
    summaryScopeOf({ ...base, classId: null, ...o })
  it('Bảo vệ, Nhân viên: NONE', () => {
    expect(s({ role: 'GUARD' })).toEqual({ kind: 'NONE' })
    expect(s({ role: 'STAFF' })).toEqual({ kind: 'NONE' })
  })
  it('Admin, quản lý, Cờ đỏ, GV nề nếp: ALL', () => {
    expect(s({ role: 'ADMIN' })).toEqual({ kind: 'ALL' })
    expect(s({ role: 'PRINCIPAL' })).toEqual({ kind: 'ALL' })
    expect(s({ role: 'STUDENT', isRedFlag: true, classId: 'c1' })).toEqual({ kind: 'ALL' })
    expect(
      s({ role: 'HOMEROOM_TEACHER', isDisciplineTeacher: true, homeroomClassIds: ['c1'] })
    ).toEqual({
      kind: 'ALL'
    })
  })
  it('học sinh: lớp mình; chưa có lớp: rỗng', () => {
    expect(s({ role: 'STUDENT', classId: 'c1' })).toEqual({ kind: 'CLASSES', classIds: ['c1'] })
    expect(s({ role: 'STUDENT' })).toEqual({ kind: 'CLASSES', classIds: [] })
  })
  it('GVCN: lớp chủ nhiệm; GV khác: ALL', () => {
    expect(s({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1', 'c2'] })).toEqual({
      kind: 'CLASSES',
      classIds: ['c1', 'c2']
    })
    expect(s({ role: 'TEACHER' })).toEqual({ kind: 'ALL' })
  })
})

describe('viewStudentProfiles (D-105)', () => {
  it('Quản lý và GVCN có lớp; GV thường, HS, Bảo vệ không', () => {
    expect(caps({ role: 'ADMIN' }).viewStudentProfiles).toBe(true)
    expect(caps({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'] }).viewStudentProfiles).toBe(
      true
    )
    expect(caps({ role: 'HOMEROOM_TEACHER' }).viewStudentProfiles).toBe(false)
    expect(caps({ role: 'TEACHER' }).viewStudentProfiles).toBe(false)
    expect(caps({ role: 'STUDENT' }).viewStudentProfiles).toBe(false)
    expect(caps({ role: 'GUARD' }).viewStudentProfiles).toBe(false)
    expect(caps({ role: 'STAFF' }).viewStudentProfiles).toBe(false)
  })
})
