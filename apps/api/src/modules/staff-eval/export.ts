import {
  isYearPeriod,
  periodLabel,
  STAFF_EVAL_RANK_LABEL,
  type StaffEvalSummariesDto,
  type StaffEvalStatus,
  type SummaryMonth
} from '@sotd/shared'
import ExcelJS from 'exceljs'
import { addTableSheet, safeCell, type Cell } from '../../lib/excel.js'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { actorOf, canReviewAny, loadDepartments } from './access'
import { forbidden, loadSetting } from './common'
import { isLateSubmit, stageTotalsFresh } from './dto'
import { loadCandidates } from './scope'
import { managedResult } from './totals'

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export const monthFileName = (month: string) => `danh-gia-thang-${month}.xlsx`
export const summaryFileName = (period: string) => `xep-loai-${period}.xlsx`

const STATUS_LABEL: Record<StaffEvalStatus, string> = {
  DRAFT: 'Chưa nộp',
  SUBMITTED: 'Đã nộp',
  REVIEWED: 'Tổ đã đánh giá',
  APPROVED: 'Đã duyệt'
}

export const MONTH_HEADERS = [
  'STT',
  'Họ tên',
  'Tổ',
  'Vị trí',
  'Trạng thái',
  'Tự chấm',
  'Tổ chấm',
  'Hiệu trưởng TC1',
  'Hiệu trưởng TC2',
  'Hiệu trưởng tổng',
  'Xếp loại',
  'Ghi chú'
] as const

const text = (v: string | null): Cell => (v === null || v === '' ? null : safeCell(v))
const monthLabel = (m: string) => `Tháng ${m.slice(5)}/${m.slice(0, 4)}`

export type MonthExportRow = Cell[]

/** Chỉ các dòng thuộc chuỗi đánh giá của người xuất (điểm chỉ lộ cho chuỗi). */
export async function loadMonthExport(
  deps: { prisma: PrismaClient },
  user: AuthUser,
  canConfig: boolean,
  q: { month: string; departmentId?: string }
): Promise<MonthExportRow[]> {
  const { prisma } = deps
  const actor = actorOf(user, canConfig)
  const depts = await loadDepartments(prisma)
  if (!canReviewAny(actor, depts)) throw forbidden()
  const setting = await loadSetting(prisma)
  const cands = await loadCandidates(
    prisma,
    actor,
    depts,
    q.month,
    q.departmentId,
    (rel) => rel === 'CHAIN'
  )
  const out: MonthExportRow[] = []
  for (const [i, c] of cands.entries()) {
    const e = c.eval
    const managed =
      e && e.formula === 'MANAGER' ? await managedResult(prisma, e, c.role, depts) : null
    const live = e?.tasks.filter((t) => t.status === 'ASSIGNED') ?? []
    const total = (k: 'SELF' | 'TEAM' | 'FINAL') => {
      const s = e?.stages.find((x) => x.stage === k)
      return s && e ? stageTotalsFresh(e, s, live, managed) : null
    }
    const self = total('SELF')
    const team = total('TEAM')
    const fin = total('FINAL')
    const rank = (fin ?? team ?? self)?.rank ?? null
    const notes: string[] = []
    if (e?.excludedReason) notes.push(`Không đánh giá: ${e.excludedReason}`)
    if (e && e.excludedReason === null && isLateSubmit(e.firstSubmittedAt, q.month, setting))
      notes.push('Nộp trễ')
    out.push([
      i + 1,
      safeCell(c.fullName),
      text(c.deptName),
      text(c.positionName),
      e ? (e.excludedReason ? 'Không đánh giá' : STATUS_LABEL[e.status]) : 'Chưa có phiếu',
      self?.total ?? null,
      team?.total ?? null,
      fin?.common ?? null,
      fin?.work ?? null,
      fin?.total ?? null,
      rank ? STAFF_EVAL_RANK_LABEL[rank] : null,
      notes.length ? safeCell(notes.join('; ')) : null
    ])
  }
  return out
}

export async function buildMonthWorkbook(month: string, rows: MonthExportRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  addTableSheet(
    wb,
    `Tháng ${month.slice(5)}-${month.slice(0, 4)}`,
    `Đánh giá nhân sự ${monthLabel(month).toLowerCase()}`,
    MONTH_HEADERS,
    rows
  )
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function monthCell(m: SummaryMonth): Cell {
  if (m.state === 'APPROVED' || m.state === 'SELF_ONLY') return m.total
  if (m.state === 'EXCLUDED') return 'Không đánh giá'
  if (m.state === 'PENDING') return 'Chưa duyệt'
  return null
}

export async function buildSummaryWorkbook(dto: StaffEvalSummariesDto): Promise<Buffer> {
  const year = isYearPeriod(dto.period)
  const headers = [
    'STT',
    'Họ tên',
    'Tổ',
    'Vị trí',
    ...dto.months.map(monthLabel),
    'Trung bình',
    'Số tháng',
    ...(year ? ['Tự xếp loại (năm)'] : []),
    'Mức theo điểm',
    'Kết quả',
    'Điểm lúc chốt',
    'Lý do',
    'Ghi chú'
  ]
  const label = (r: keyof typeof STAFF_EVAL_RANK_LABEL | null) =>
    r ? STAFF_EVAL_RANK_LABEL[r] : null
  const rows: Cell[][] = dto.rows.map((r, i) => [
    i + 1,
    safeCell(r.fullName),
    text(r.departmentName),
    text(r.positionName),
    ...r.months.map(monthCell),
    r.average,
    r.monthCount,
    ...(year ? [label(r.selfRank)] : []),
    label(r.scoreRank),
    label(r.decision?.rank ?? null),
    r.decision?.average ?? null,
    text(r.decision?.reason ?? null),
    r.decision?.outdated ? 'Dữ liệu tháng đã đổi sau khi chốt' : null
  ])
  const wb = new ExcelJS.Workbook()
  addTableSheet(
    wb,
    dto.period.replace('-', ' '),
    `Xếp loại ${periodLabel(dto.period)}`,
    headers,
    rows
  )
  return Buffer.from(await wb.xlsx.writeBuffer())
}
