import { describe, expect, it } from 'vitest'
import { computeCapabilities } from '../src/permissions'
import {
  ASSISTANT_MAX_STEPS,
  assistantChatSchema,
  filterSteps,
  redactForAi,
  type GuideViewer
} from '../src/assistant'

const caps = (over: Parameters<typeof computeCapabilities>[0]) => computeCapabilities(over)
const redFlag = caps({
  role: 'STUDENT',
  isRedFlag: true,
  isDisciplineTeacher: false,
  homeroomClassIds: [],
  monitorClassId: null
})
const plainStudent = caps({
  role: 'STUDENT',
  isRedFlag: false,
  isDisciplineTeacher: false,
  homeroomClassIds: [],
  monitorClassId: null
})
const user = (capabilities: GuideViewer['capabilities']): GuideViewer => ({
  guest: false,
  capabilities
})
const guest: GuideViewer = { guest: true, capabilities: null }
const step = (target: string, extra: object = {}) => ({
  target,
  title: `Bước ${target}`,
  body: 'Nội dung',
  ...extra
})

describe('redactForAi', () => {
  it('che email và dãy số dài', () => {
    const out = redactForAi('mail a@b.vn, sđt 0912 345 678, cccd 012345678901')
    expect(out).not.toMatch(/a@b\.vn/)
    expect(out).not.toMatch(/\d{4}/)
    expect(out).toContain('[email]')
    expect(out.match(/\[số\]/g)).toHaveLength(2)
  })
  it('giữ số ngắn và chữ thường', () => {
    expect(redactForAi('lớp 10A1 tiết 3, 12345678 điểm')).toBe('lớp 10A1 tiết 3, 12345678 điểm')
  })
  it('che số có dấu chấm', () => {
    expect(redactForAi('091.234.5678')).toBe('[số]')
  })
})

describe('assistantChatSchema', () => {
  const ok = { message: 'Chấm điểm thế nào?', history: [], page: '/ne-nep/cham-diem' }
  it('hợp lệ', () => {
    expect(assistantChatSchema.parse(ok).message).toBe('Chấm điểm thế nào?')
  })
  it('chặn message rỗng hoặc > 500', () => {
    expect(assistantChatSchema.safeParse({ ...ok, message: '   ' }).success).toBe(false)
    expect(assistantChatSchema.safeParse({ ...ok, message: 'a'.repeat(501) }).success).toBe(false)
    expect(assistantChatSchema.safeParse({ ...ok, message: 'a'.repeat(500) }).success).toBe(true)
  })
  it('chặn history > 6 lượt, text > 1000, page > 200', () => {
    const turn = { role: 'user' as const, text: 'x' }
    expect(assistantChatSchema.safeParse({ ...ok, history: Array(7).fill(turn) }).success).toBe(
      false
    )
    expect(
      assistantChatSchema.safeParse({ ...ok, history: [{ ...turn, text: 'x'.repeat(1001) }] })
        .success
    ).toBe(false)
    expect(assistantChatSchema.safeParse({ ...ok, page: '/' + 'a'.repeat(200) }).success).toBe(
      false
    )
  })
})

describe('filterSteps', () => {
  it('bỏ id lạ và dữ liệu không phải bước', () => {
    const out = filterSteps(
      [step('nav.scoring'), step('bịa.đặt'), null, 'x', { title: 'a' }],
      user(redFlag)
    )
    expect(out.map((s) => s.target)).toEqual(['nav.scoring'])
  })

  it('bỏ bước thiếu quyền', () => {
    const out = filterSteps([step('nav.scoring'), step('nav.content')], user(redFlag))
    expect(out.map((s) => s.target)).toEqual(['nav.scoring'])
    expect(filterSteps([step('nav.scoring')], user(plainStudent))).toEqual([])
  })

  it('người đã đăng nhập không nhận bước trang khách', () => {
    const out = filterSteps([step('register.email'), step('nav.scoring')], user(redFlag))
    expect(out.map((s) => s.target)).toEqual(['nav.scoring'])
  })

  it('khách chỉ nhận bước trang khách', () => {
    const out = filterSteps(
      [step('register.email'), step('nav.scoring'), step('user.avatar'), step('auth.login')],
      guest
    )
    expect(out.map((s) => s.target)).toEqual(['register.email', 'auth.login'])
  })

  it('cắt còn tối đa 8 bước', () => {
    const many = Array.from({ length: 12 }, () => step('nav.scoring'))
    expect(filterSteps(many, user(redFlag))).toHaveLength(ASSISTANT_MAX_STEPS)
  })

  it('chuẩn hóa trường: thiếu title lấy nhãn catalog, cắt độ dài, bỏ text rỗng', () => {
    const [s] = filterSteps(
      [{ target: 'scoring.target', text: '  ', body: 'b'.repeat(400) }],
      user(redFlag)
    )
    expect(s!.title.length).toBeGreaterThan(0)
    expect(s!.body).toHaveLength(300)
    expect(s!.text).toBeUndefined()
    const [t] = filterSteps([step('scoring.target', { text: ' 101 ' })], user(redFlag))
    expect(t!.text).toBe('101')
  })

  it('đã đăng nhập nhưng capabilities null (chờ duyệt...): không có bước nào', () => {
    const out = filterSteps(
      [step('nav.scoring'), step('user.avatar'), step('auth.login')],
      user(null)
    )
    expect(out).toEqual([])
  })

  it('nav.manage qua khi có approveUsers hoặc manageOrg; nav.discipline/academics có cổng quyền', () => {
    const only = (k: keyof typeof plainStudent) => ({ ...plainStudent, [k]: true })
    const ok = (id: string, c: typeof plainStudent) => filterSteps([step(id)], user(c)).length === 1
    expect(ok('nav.manage', only('approveUsers'))).toBe(true)
    expect(ok('nav.manage', only('manageOrg'))).toBe(true)
    expect(ok('nav.manage', plainStudent)).toBe(false)
    for (const k of [
      'score',
      'viewAppeals',
      'viewDisciplineSummary',
      'manageCriteria',
      'manageRedFlags'
    ] as const) {
      expect(ok('nav.discipline', only(k))).toBe(true)
    }
    expect(ok('nav.discipline', { ...plainStudent, viewDisciplineSummary: false })).toBe(false)
    expect(ok('nav.academics', only('viewLeave'))).toBe(true)
    expect(ok('nav.academics', only('viewAcademics'))).toBe(true)
    expect(ok('nav.academics', { ...plainStudent, viewAcademics: false, viewLeave: false })).toBe(
      false
    )
  })
})
