import type { WeeklyReportDto } from '@sotd/shared'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import {
  buildWeeklyReportWorkbook,
  DETAIL_HEADERS,
  reportFileName,
  SUMMARY_HEADERS,
  type ReportDetailRow
} from '../../src/modules/reports/excel.js'

const report: WeeklyReportDto = {
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  openAppeals: 0,
  rows: [
    {
      rank: 1,
      classId: 'c1',
      className: '6A',
      homeroomTeacherName: null,
      classScore: 0,
      areaScore: 4.5,
      dormScore: 0,
      total: 12
    },
    {
      rank: 1,
      classId: 'c2',
      className: '10A1',
      homeroomTeacherName: 'Cô Hoa',
      classScore: 0,
      areaScore: 0,
      dormScore: 0,
      total: 12
    }
  ]
}
// Spec: dòng 3 cột A..G = 1, '6A', trống, 7.5, 4.5, 0, 12 (Lớp học 7.5, Khu vực 4.5, Kí túc 0)
report.rows[0]!.classScore = 7.5

const details: ReportDetailRow[] = [
  {
    createdAt: new Date('2026-12-08T13:15:00Z'),
    tab: 'DORM',
    targetName: 'P101',
    className: '10A1',
    criterionName: 'Vệ sinh',
    score: 4,
    maxScore: 5,
    note: null,
    scorerName: 'Thầy Minh',
    isReminder: false,
    adjustedByAppeal: true
  },
  {
    createdAt: new Date('2026-12-08T14:00:00Z'),
    tab: 'CLASS',
    targetName: 'P201',
    className: '10A2',
    criterionName: 'Nhắc nhở',
    score: 0,
    maxScore: 0,
    note: 'Chưa đổ rác',
    scorerName: 'Thầy Minh',
    isReminder: true,
    adjustedByAppeal: false
  },
  {
    createdAt: new Date('2026-12-08T15:00:00Z'),
    tab: 'DORM',
    targetName: 'P000',
    className: null,
    criterionName: 'Vệ sinh',
    score: 3,
    maxScore: 5,
    note: '=HYPERLINK("http://x","bấm")',
    scorerName: 'Thầy Minh',
    isReminder: false,
    adjustedByAppeal: false
  }
]

async function load(buf: Buffer) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as unknown as ArrayBuffer)
  return wb
}

describe('buildWeeklyReportWorkbook', () => {
  it('builds Tổng hợp and Chi tiết sheets', async () => {
    const wb = await load(await buildWeeklyReportWorkbook(report, details))
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Tổng hợp', 'Chi tiết'])

    const s = wb.getWorksheet('Tổng hợp')!
    expect(s.getCell('A1').value).toBe('Báo cáo thi đua tuần 07/12/2026 – 13/12/2026')
    expect((s.getRow(2).values as unknown[]).slice(1, 8)).toEqual([...SUMMARY_HEADERS])
    expect(s.getCell('A3').value).toBe(1)
    expect(s.getCell('B3').value).toBe('6A')
    expect(s.getCell('C3').value == null).toBe(true)
    expect(s.getCell('D3').value).toBe(7.5)
    expect(s.getCell('E3').value).toBe(4.5)
    expect(s.getCell('F3').value).toBe(0)
    expect(s.getCell('G3').value).toBe(12)
    expect(s.getCell('G3').type).toBe(ExcelJS.ValueType.Number)
    expect(s.getCell('C4').value).toBe('Cô Hoa')
    expect(s.views[0]).toMatchObject({ state: 'frozen', ySplit: 2 })

    const d = wb.getWorksheet('Chi tiết')!
    expect((d.getRow(2).values as unknown[]).slice(1, 12)).toEqual([...DETAIL_HEADERS])
    const r3 = (d.getRow(3).values as unknown[]).slice(1, 12)
    expect(r3[0]).toBe('20:15 08/12/2026')
    expect(r3[1]).toBe('Kí túc')
    expect(r3.slice(2, 7)).toEqual(['P101', '10A1', 'Vệ sinh', 4, 5])
    expect(r3[7] == null).toBe(true)
    expect(r3.slice(8)).toEqual(['Thầy Minh', 'Không', 'Có'])

    expect(d.getCell('F4').value == null).toBe(true)
    expect(d.getCell('G4').value == null).toBe(true)
    expect(d.getCell('J4').value).toBe('Có')

    expect(d.getCell('D5').value == null).toBe(true)
    expect(d.getCell('H5').type).toBe(ExcelJS.ValueType.String)
    expect(d.getCell('H5').value).toBe('=HYPERLINK("http://x","bấm")')
    expect(d.autoFilter).toBe('A2:K2')
    expect(d.views[0]).toMatchObject({ state: 'frozen', ySplit: 2 })
  })

  it('still builds with no details', async () => {
    const wb = await load(await buildWeeklyReportWorkbook({ ...report, rows: [] }, []))
    expect(wb.worksheets).toHaveLength(2)
    expect(wb.getWorksheet('Chi tiết')!.rowCount).toBe(2)
  })

  it('names the file by week', () => {
    expect(reportFileName('2026-12-07')).toBe('bao-cao-thi-dua-2026-12-07.xlsx')
  })
})
