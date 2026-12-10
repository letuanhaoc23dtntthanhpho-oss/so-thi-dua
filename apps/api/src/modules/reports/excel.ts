import { addDays, dayKeyText, vnDateTimeText, type WeeklyRankingDto } from '@sotd/shared'
import ExcelJS from 'exceljs'
import { addTableSheet } from '../../lib/excel.js'

export type ReportDetailRow = {
  createdAt: Date
  categoryName: string
  targetName: string
  className: string | null
  criterionName: string
  score: number
  maxScore: number
  deduction: number
  note: string | null
  scorerName: string | null
  isReminder: boolean
  adjustedByAppeal: boolean
}

export const REPORT_SUMMARY_SHEET = 'Tổng hợp'
export const REPORT_DETAIL_SHEET = 'Chi tiết'
/** Tiêu đề bảng tổng hợp: Khối, Hạng, Lớp, từng nội dung chấm (điểm trừ), Tổng trừ. */
export const summaryHeaders = (categories: { name: string }[]): string[] => [
  'Khối',
  'Hạng',
  'Lớp',
  ...categories.map((c) => c.name),
  'Tổng trừ'
]
export const DETAIL_HEADERS = [
  'Thời gian',
  'Loại',
  'Đối tượng',
  'Lớp',
  'Tiêu chí',
  'Điểm',
  'Tối đa',
  'Điểm trừ',
  'Ghi chú',
  'Người chấm',
  'Nhắc nhở',
  'Đã sửa qua xem lại'
] as const

export function reportTitle(weekStart: string): string {
  return `Báo cáo thi đua tuần ${dayKeyText(weekStart)} – ${dayKeyText(addDays(weekStart, 6))}`
}

export function reportFileName(weekStart: string): string {
  return `bao-cao-thi-dua-${weekStart}.xlsx`
}

export async function buildWeeklyReportWorkbook(
  report: WeeklyRankingDto,
  details: ReportDetailRow[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const title = reportTitle(report.weekStart)
  addTableSheet(
    wb,
    REPORT_SUMMARY_SHEET,
    title,
    summaryHeaders(report.categories),
    report.groups.flatMap((g) =>
      g.rows.map((r) => [
        g.label,
        r.rank,
        r.className,
        ...report.categories.map((c) => r.deductions[c.id] ?? 0),
        r.total
      ])
    )
  )
  const detail = addTableSheet(
    wb,
    REPORT_DETAIL_SHEET,
    title,
    DETAIL_HEADERS,
    details.map((d) => [
      vnDateTimeText(d.createdAt),
      d.categoryName,
      d.targetName,
      d.className,
      d.criterionName,
      d.isReminder ? null : d.score,
      d.isReminder ? null : d.maxScore,
      d.isReminder ? null : d.deduction,
      d.note,
      d.scorerName,
      d.isReminder ? 'Có' : 'Không',
      d.adjustedByAppeal ? 'Có' : 'Không'
    ])
  )
  detail.autoFilter = 'A2:L2'
  return Buffer.from(await wb.xlsx.writeBuffer())
}
