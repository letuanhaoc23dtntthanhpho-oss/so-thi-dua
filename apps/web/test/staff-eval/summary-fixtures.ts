import type {
  StaffEvalRank,
  StaffEvalSummariesDto,
  StaffEvalSummaryRowDto,
  StaffEvalYearDto,
  SummaryDecision,
  SummaryMonth
} from '@sotd/shared'

export const sumRow = (
  key: string,
  over: Partial<StaffEvalSummaryRowDto> = {}
): StaffEvalSummaryRowDto => ({
  key,
  userId: key,
  fullName: `Người ${key}`,
  departmentId: 'd1',
  departmentName: 'Tự nhiên 1',
  positionName: 'Giáo viên',
  quotaGroup: 'Giáo viên',
  months: [
    { month: '2026-10', state: 'APPROVED', total: 91, rank: 'EXCELLENT' },
    { month: '2026-11', state: 'APPROVED', total: 93, rank: 'EXCELLENT' },
    { month: '2026-12', state: 'APPROVED', total: 95, rank: 'EXCELLENT' }
  ],
  average: 93,
  monthCount: 3,
  scoreRank: 'EXCELLENT',
  suggestion: { rank: 'EXCELLENT', note: null },
  selfRank: null,
  decision: null,
  canDecide: true,
  ...over
})

export const decision = (
  rank: StaffEvalRank,
  over: Partial<SummaryDecision> = {}
): SummaryDecision => ({
  rank,
  reason: null,
  average: 93,
  decidedByName: 'Hiệu trưởng',
  decidedAt: '2026-12-31T03:00:00.000Z',
  outdated: false,
  ...over
})

export const summaries = (
  rows: StaffEvalSummaryRowDto[],
  over: Partial<StaffEvalSummariesDto> = {}
): StaffEvalSummariesDto => ({
  period: '2026-Q4',
  months: ['2026-10', '2026-11', '2026-12'],
  departments: [{ id: 'd1', name: 'Tự nhiên 1' }],
  closable: true,
  setting: { quotaPct: 20, quotaNote: null, schoolRank: null },
  rows,
  scopes: [],
  ...over
})

export const ym = (
  month: string,
  total: number | null,
  over: Partial<SummaryMonth> = {}
): SummaryMonth => ({
  month,
  state: total === null ? 'NONE' : 'APPROVED',
  total,
  rank: total === null ? null : total >= 90 ? 'EXCELLENT' : 'GOOD',
  ...over
})

export const yearDto = (over: Partial<StaffEvalYearDto> = {}): StaffEvalYearDto => ({
  year: '2026',
  userId: 'u1',
  fullName: 'Nguyễn Thị Hoa',
  departmentName: 'Tự nhiên 1',
  positionName: 'Giáo viên',
  isPrincipal: false,
  principalName: null,
  months: Array.from({ length: 12 }, (_, i) => ym(`2026-${String(i + 1).padStart(2, '0')}`, null)),
  quarters: ['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'].map((period) => ({
    period,
    average: null,
    monthCount: 0,
    decision: null
  })),
  average: null,
  monthCount: 0,
  selfRank: null,
  canSelfRank: false,
  schoolRank: null,
  decision: null,
  ...over
})
