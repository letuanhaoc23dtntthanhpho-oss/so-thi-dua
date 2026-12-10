import type { WeeklyRankingDto } from '@sotd/shared'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import {
  buildWeeklyReportWorkbook,
  DETAIL_HEADERS,
  reportFileName,
  summaryHeaders,
  type ReportDetailRow
} from '../../src/modules/reports/excel.js'

const report: WeeklyRankingDto = {
  weekStart: '2026-12-07',
  categories: [
    { id: 'k1', name: 'Nội vụ' },
    { id: 'k2', name: 'Nền nếp' }
  ],
  groups: [
    {
      key: 'THCS',
      label: 'THCS (khối 6–9)',
      rows: [
        { rank: 1, classId: 'c1', className: '6A', deductions: { k1: 1.5, k2: 0 }, total: 1.5 }
      ]
    },
    {
      key: 'THPT',
      label: 'THPT (khối 10–12)',
      rows: [
        { rank: 1, classId: 'c2', className: '10A1', deductions: { k1: 2, k2: 0 }, total: 2 },
        { rank: 2, classId: 'c3', className: '10A2', deductions: { k1: 3, k2: 1 }, total: 4 }
      ]
    }
  ]
}

const base: ReportDetailRow = {
  createdAt: new Date('2026-12-08T13:15:00Z'),
  categoryName: 'Nội vụ',
  targetName: 'P101',
  className: '10A1',
  criterionName: 'Vệ sinh',
  score: 4,
  maxScore: 5,
  deduction: 1,
  note: null,
  scorerName: 'Thầy Minh',
  isReminder: false,
  adjustedByAppeal: true
}
const details: ReportDetailRow[] = [
  base,
  {
    ...base,
    criterionName: 'Nhắc nhở',
    score: 0,
    maxScore: 0,
    deduction: 0,
    isReminder: true,
    adjustedByAppeal: false
  },
  { ...base, className: null, note: '=HYPERLINK("http://x","bấm")', adjustedByAppeal: false }
]

async function load(buf: Buffer) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as unknown as ArrayBuffer)
  return wb
}

describe('buildWeeklyReportWorkbook', () => {
  it('Tổng hợp có cột từng nội dung và Tổng trừ; Chi tiết có Điểm trừ', async () => {
    const wb = await load(await buildWeeklyReportWorkbook(report, details))
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Tổng hợp', 'Chi tiết'])
    const s = wb.getWorksheet('Tổng hợp')!
    expect(s.getCell('A1').value).toBe('Báo cáo thi đua tuần 07/12/2026 – 13/12/2026')
    expect((s.getRow(2).values as unknown[]).slice(1, 7)).toEqual(summaryHeaders(report.categories))
    expect((s.getRow(3).values as unknown[]).slice(1, 7)).toEqual([
      'THCS (khối 6–9)',
      1,
      '6A',
      1.5,
      0,
      1.5
    ])
    expect(s.getCell('F3').value).toBe(1.5)
    expect(s.getCell('F5').value).toBe(4)
    expect(s.getCell('F5').type).toBe(ExcelJS.ValueType.Number)
    expect(s.views[0]).toMatchObject({ state: 'frozen', ySplit: 2 })

    const d = wb.getWorksheet('Chi tiết')!
    expect((d.getRow(2).values as unknown[]).slice(1, 13)).toEqual([...DETAIL_HEADERS])
    const r3 = (d.getRow(3).values as unknown[]).slice(1, 13)
    expect(r3.slice(0, 8)).toEqual([
      '20:15 08/12/2026',
      'Nội vụ',
      'P101',
      '10A1',
      'Vệ sinh',
      4,
      5,
      1
    ])
    expect(r3.slice(9)).toEqual(['Thầy Minh', 'Không', 'Có'])
    expect(d.getCell('F4').value == null).toBe(true)
    expect(d.getCell('K4').value).toBe('Có')
    expect(d.getCell('H4').value == null).toBe(true)
    expect(d.getCell('I5').type).toBe(ExcelJS.ValueType.String)
    expect(d.getCell('I5').value).toBe('=HYPERLINK("http://x","bấm")')
    expect(d.autoFilter).toBe('A2:L2')
  })

  it('vẫn dựng được khi không có dữ liệu', async () => {
    const wb = await load(await buildWeeklyReportWorkbook({ ...report, groups: [] }, []))
    expect(wb.worksheets).toHaveLength(2)
    expect(wb.getWorksheet('Chi tiết')!.rowCount).toBe(2)
  })

  it('đặt tên file theo tuần', () => {
    expect(reportFileName('2026-12-07')).toBe('bao-cao-thi-dua-2026-12-07.xlsx')
  })
})
