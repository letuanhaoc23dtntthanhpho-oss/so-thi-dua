import { describe, expect, it } from 'vitest'
import {
  COMMON_CRITERIA,
  COMMON_GROUPS,
  COMMON_MAX,
  addMonths,
  computeStaffEvalTotals,
  isValidCriterionScore,
  managedResultPct,
  missingForSubmit,
  nextMonthDeadline,
  staffEvalRank,
  suggestedMonthly,
  taskRatios,
  vnMonthKey,
  workScore,
  type StaffEvalStageData
} from '../src'

const lv = (l100: number, l75: number, l50: number, l25: number) => ({ l100, l75, l50, l25 })

describe('workScore (ví dụ của trường)', () => {
  it('giao 96, xong 90 => 62.95', () => {
    const r = taskRatios([
      {
        coefficient: 1,
        assigned: 96,
        done: 90,
        quality: lv(76, 12, 3, 0),
        progress: lv(78, 6, 0, 0)
      }
    ])!
    expect(workScore(r)).toBe(62.95)
  })
  it('quản lý giao 73, xong 72 => 60.36', () => {
    const r = taskRatios([
      {
        coefficient: 1,
        assigned: 73,
        done: 72,
        quality: lv(37, 8, 8, 1),
        progress: lv(41, 7, 14, 3)
      }
    ])!
    expect(workScore(r, { d: 95, org: 90, unity: 95 })).toBe(60.36)
  })
  it('hoàn thành nhiều hơn giao thì a = 100', () => {
    const r = taskRatios([
      { coefficient: 1, assigned: 10, done: 15, quality: lv(0, 0, 0, 0), progress: lv(0, 0, 0, 0) }
    ])!
    expect(r.a).toBe(100)
  })
  it('tổng giao 0 => null', () => {
    expect(taskRatios([])).toBeNull()
    expect(
      taskRatios([
        { coefficient: 2, assigned: 0, done: 3, quality: lv(0, 0, 0, 0), progress: lv(0, 0, 0, 0) }
      ])
    ).toBeNull()
  })
})

describe('COMMON_CRITERIA', () => {
  it('tổng max 30, mỗi nhóm 10, đủ 10 mục 5 mức', () => {
    expect(COMMON_CRITERIA).toHaveLength(10)
    expect(COMMON_CRITERIA.reduce((s, c) => s + c.max, 0)).toBe(COMMON_MAX)
    for (const g of ['I', 'II', 'III'] as const) {
      const sum = COMMON_CRITERIA.filter((c) => c.group === g).reduce((s, c) => s + c.max, 0)
      expect(sum).toBe(10)
      expect(COMMON_GROUPS[g].max).toBe(10)
    }
    for (const c of COMMON_CRITERIA) {
      expect(c.levels).toHaveLength(5)
      expect(c.levels[0]!.max).toBe(c.max)
      expect(c.label).not.toContain('mỗi cá nhân')
    }
  })
  it('isValidCriterionScore', () => {
    expect(isValidCriterionScore('I.1', 1, 5)).toBe(true)
    expect(isValidCriterionScore('I.1', 1, 4)).toBe(false)
    expect(isValidCriterionScore('I.1', 5, 0)).toBe(true)
    expect(isValidCriterionScore('I.1', 5, 0.25)).toBe(false)
    expect(isValidCriterionScore('I.2', 5, 1)).toBe(true)
    expect(isValidCriterionScore('II.1', 5, 0.5)).toBe(true)
    expect(isValidCriterionScore('II.1', 5, 0.75)).toBe(false)
    expect(isValidCriterionScore('II.1', 2, 2)).toBe(true)
    expect(isValidCriterionScore('II.1', 6, 2)).toBe(false)
    expect(isValidCriterionScore('II.1', 0, 2)).toBe(false)
    expect(isValidCriterionScore('II.1', 1.5, 2)).toBe(false)
    expect(isValidCriterionScore('X.1', 1, 2)).toBe(false)
    expect(isValidCriterionScore('II.1', 5, 0.1)).toBe(false)
    expect(isValidCriterionScore('II.1', 5, Number.NaN)).toBe(false)
  })
})

describe('staffEvalRank', () => {
  it('ngưỡng', () => {
    expect(staffEvalRank(49.99)).toBe('FAILED')
    expect(staffEvalRank(50)).toBe('COMPLETED')
    expect(staffEvalRank(69.99)).toBe('COMPLETED')
    expect(staffEvalRank(70)).toBe('GOOD')
    expect(staffEvalRank(89.99)).toBe('GOOD')
    expect(staffEvalRank(90)).toBe('EXCELLENT')
    expect(staffEvalRank(95, true)).toBe('FAILED')
  })
})

describe('managedResultPct', () => {
  it('mọi nhánh', () => {
    expect(managedResultPct([])).toBe(100)
    expect(managedResultPct([50, 80])).toBe(100)
    expect(managedResultPct([49.99, 80])).toBe(50)
    expect(managedResultPct([49, null])).toBe(50)
    expect(managedResultPct([80, null])).toBeNull()
  })
})

describe('thời gian và số lượng gợi ý', () => {
  it('suggestedMonthly', () => {
    expect(suggestedMonthly(525)).toBe(58)
    expect(suggestedMonthly(210)).toBe(23)
    expect(suggestedMonthly(16)).toBe(2)
    expect(suggestedMonthly(4)).toBe(0)
  })
  it('nextMonthDeadline', () => {
    expect(nextMonthDeadline('2026-12', 2).toISOString()).toBe('2027-01-01T17:00:00.000Z')
    expect(nextMonthDeadline('2026-05', 5).toISOString()).toBe('2026-06-04T17:00:00.000Z')
  })
  it('vnMonthKey quanh nửa đêm', () => {
    expect(vnMonthKey(new Date('2026-11-30T16:59:59Z'))).toBe('2026-11')
    expect(vnMonthKey(new Date('2026-11-30T17:00:00Z'))).toBe('2026-12')
    expect(vnMonthKey(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01')
  })
  it('addMonths qua năm', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-11', 14)).toBe('2028-01')
    expect(addMonths('2026-12', -12)).toBe('2025-12')
  })
})

const allCriteria = (score: (max: number) => number) =>
  COMMON_CRITERIA.map((c) => ({ key: c.key, level: 1, score: score(c.max) }))
const result = (taskId: string, done: number, q: number[], p: number[]) => ({
  taskId,
  done,
  q100: q[0]!,
  q75: q[1]!,
  q50: q[2]!,
  q25: q[3]!,
  p100: p[0]!,
  p75: p[1]!,
  p50: p[2]!,
  p25: p[3]!,
  evidenceUrl: null
})

describe('computeStaffEvalTotals', () => {
  const t1 = { id: 't1', coefficient: 1, assigned: 96 }
  const staffData: StaffEvalStageData = {
    criteria: allCriteria((m) => m),
    tasks: [result('t1', 90, [76, 12, 3, 0], [78, 6, 0, 0])],
    orgPct: null,
    unityPct: null
  }
  it('STAFF: 30 + 62.95 = 92.95, d luôn null', () => {
    const t = computeStaffEvalTotals({ formula: 'STAFF', data: staffData, tasks: [t1], d: 77 })
    expect(t).toMatchObject({ common: 30, work: 62.95, total: 92.95, d: null, rank: 'EXCELLENT' })
    expect(t.a).toBe(93.75)
    expect(t.b).toBe(90.1)
    expect(t.c).toBe(85.94)
  })
  it('forcedFail', () => {
    const t = computeStaffEvalTotals({
      formula: 'STAFF',
      data: staffData,
      tasks: [t1],
      d: null,
      forcedFail: true
    })
    expect(t.rank).toBe('FAILED')
  })
  it('MANAGER theo ví dụ 60.36', () => {
    const data: StaffEvalStageData = {
      criteria: [],
      tasks: [result('m', 72, [37, 8, 8, 1], [41, 7, 14, 3])],
      orgPct: 90 as unknown as 100,
      unityPct: 95 as unknown as 100
    }
    const t = computeStaffEvalTotals({
      formula: 'MANAGER',
      data,
      tasks: [{ id: 'm', coefficient: 1, assigned: 73 }],
      d: 95
    })
    expect(t.work).toBe(60.36)
    expect(t.d).toBe(95)
    expect(t.total).toBe(60.36)
  })
  it('MANAGER d null: tạm 100 nhưng trả d null; đ/e null tính 100', () => {
    const data: StaffEvalStageData = {
      criteria: [],
      tasks: [result('t1', 96, [96, 0, 0, 0], [96, 0, 0, 0])],
      orgPct: null,
      unityPct: null
    }
    const t = computeStaffEvalTotals({ formula: 'MANAGER', data, tasks: [t1], d: null })
    expect(t.d).toBeNull()
    expect(t.work).toBe(70)
  })
  it('việc chưa có kết quả tính 0; không giao việc => work/total/rank null', () => {
    const t = computeStaffEvalTotals({
      formula: 'STAFF',
      data: { criteria: [], tasks: [], orgPct: null, unityPct: null },
      tasks: [t1],
      d: null
    })
    expect(t.work).toBe(0)
    expect(t.total).toBe(0)
    const n = computeStaffEvalTotals({
      formula: 'STAFF',
      data: staffData,
      tasks: [],
      d: null
    })
    expect(n).toMatchObject({ common: 30, work: null, total: null, rank: null, a: null })
  })
  it('không làm tròn a/b/c trước khi tính work', () => {
    // a=b=c=1/3*100: 33.333.. => work = 23.33; nếu làm tròn trước vẫn 23.33, nên dùng ca khác
    const data: StaffEvalStageData = {
      criteria: [],
      tasks: [result('t', 1, [1, 0, 0, 0], [0, 0, 0, 0])],
      orgPct: null,
      unityPct: null
    }
    const t = computeStaffEvalTotals({
      formula: 'STAFF',
      data,
      tasks: [{ id: 't', coefficient: 1, assigned: 3 }],
      d: null
    })
    // (33.3333 + 33.3333 + 0)/3 * 0.7 = 15.5556 -> 15.56 (làm tròn trước: 33.33*2/3*.7 = 15.554 -> 15.55)
    expect(t.work).toBe(15.56)
    expect(t.a).toBe(33.33)
  })
  it('bỏ khóa lạ và đếm khóa trùng một lần', () => {
    const t = computeStaffEvalTotals({
      formula: 'STAFF',
      data: {
        criteria: [
          { key: 'I.1', level: 1, score: 5 },
          { key: 'I.1', level: 2, score: 4 },
          { key: 'ZZ', level: 1, score: 5 }
        ],
        tasks: [],
        orgPct: null,
        unityPct: null
      },
      tasks: [],
      d: null
    })
    expect(t.common).toBe(4)
  })
})

describe('missingForSubmit', () => {
  it('liệt kê phần thiếu', () => {
    const data: StaffEvalStageData = {
      criteria: [{ key: 'I.1', level: 1, score: 5 }],
      tasks: [result('a', 1, [0, 0, 0, 0], [0, 0, 0, 0])],
      orgPct: 100,
      unityPct: null
    }
    const m = missingForSubmit('MANAGER', data, ['a', 'b'])
    expect(m.criteria).toHaveLength(9)
    expect(m.criteria).not.toContain('I.1')
    expect(m.tasks).toEqual(['b'])
    expect(m.manager).toEqual(['unity'])
    expect(missingForSubmit('STAFF', data, ['a']).manager).toEqual([])
  })
})

describe('điểm công việc rơi đúng nửa', () => {
  it('khớp phép tính bằng số nguyên với mọi số lượng nhỏ', () => {
    const none = { l100: 0, l75: 0, l50: 0, l25: 0 }
    const wrong: string[] = []
    for (let assigned = 1; assigned <= 60; assigned++)
      for (let done = 0; done <= assigned; done++)
        for (const [q75, p50] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [2, 1]
        ] as const) {
          if (done < 2) continue
          const r = taskRatios([
            {
              coefficient: 1.35,
              assigned,
              done,
              quality: { ...none, l100: done - q75, l75: q75 },
              progress: { ...none, l100: done - p50, l50: p50 }
            }
          ])!
          // a + b + c theo phần trăm của một đơn vị, mẫu số chung là số được giao
          const sum = 300 * done - 25 * q75 - 50 * p50
          const staff = Math.floor((2 * 70 * sum + 3 * assigned) / (6 * assigned)) / 100
          const m = { d: 50, org: 100, unity: 50 }
          const all = sum + 200 * assigned
          const manager = Math.floor((2 * 70 * all + 6 * assigned) / (12 * assigned)) / 100
          if (workScore(r) !== staff) wrong.push(`${done}/${assigned}: ${workScore(r)} ≠ ${staff}`)
          if (workScore(r, m) !== manager)
            wrong.push(`quản lý ${done}/${assigned}: ${workScore(r, m)} ≠ ${manager}`)
        }
    expect(wrong.slice(0, 5)).toEqual([])
  })
})
