import {
  addDays,
  dayKeyText,
  SCORING_TAB_LABEL,
  vnDateTimeText,
  type ScoringTab,
  type WeeklyReportDto
} from '@sotd/shared'
import ExcelJS from 'exceljs'
import { addTableSheet } from '../../lib/excel.js'

export type ReportDetailRow = {
  createdAt: Date
  tab: ScoringTab
  targetName: string
  className: string | null
  criterionName: string
  score: number
  maxScore: number
  note: string | null
  scorerName: string
  isReminder: boolean
  adjustedByAppeal: boolean
}

export const REPORT_SUMMARY_SHEET = 'Tổng hợp'
export const REPORT_DETAIL_SHEET = 'Chi tiết'
export const SUMMARY_HEADERS = [
  'Hạng',
  'Lớp',
  'GVCN',
  'Lớp học',
  'Khu vực',
  'Kí túc',
  'Tổng'
] as const
export const DETAIL_HEADERS = [
  'Thời gian',
  'Loại',
  'Đối tượng',
  'Lớp',
  'Tiêu chí',
  'Điểm',
  'Tối đa',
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
  report: WeeklyReportDto,
  details: ReportDetailRow[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const title = reportTitle(report.weekStart)
  addTableSheet(
    wb,
    REPORT_SUMMARY_SHEET,
    title,
    SUMMARY_HEADERS,
    report.rows.map((r) => [
      r.rank,
      r.className,
      r.homeroomTeacherName,
      r.classScore,
      r.areaScore,
      r.dormScore,
      r.total
    ])
  )
  const detail = addTableSheet(
    wb,
    REPORT_DETAIL_SHEET,
    title,
    DETAIL_HEADERS,
    details.map((d) => [
      vnDateTimeText(d.createdAt),
      SCORING_TAB_LABEL[d.tab],
      d.targetName,
      d.className,
      d.criterionName,
      d.isReminder ? null : d.score,
      d.isReminder ? null : d.maxScore,
      d.note,
      d.scorerName,
      d.isReminder ? 'Có' : 'Không',
      d.adjustedByAppeal ? 'Có' : 'Không'
    ])
  )
  detail.autoFilter = 'A2:K2'
  return Buffer.from(await wb.xlsx.writeBuffer())
}
