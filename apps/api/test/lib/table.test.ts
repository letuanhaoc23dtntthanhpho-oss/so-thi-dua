import ExcelJS from 'exceljs'
import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import { safeCell } from '../../src/lib/excel.js'
import { assertExportSize, exportFileName, sendXlsx, skipTake } from '../../src/lib/table.js'

describe('table lib', () => {
  it('skipTake', () => {
    expect(skipTake({ page: 3, pageSize: 15 })).toEqual({ skip: 30, take: 15 })
  })
  it('assertExportSize', () => {
    expect(() => assertExportSize(10_000)).not.toThrow()
    expect(() => assertExportSize(10_001)).toThrowError(
      expect.objectContaining({ status: 400, code: 'export_too_large' })
    )
  })
  it('exportFileName giờ VN, ASCII', () => {
    expect(exportFileName('Xếp hạng', new Date('2026-12-09T12:05:00Z'))).toBe(
      'xep-hang_20261209_1905.xlsx'
    )
    expect(exportFileName('bang-xep-hang', new Date('2026-12-09T18:00:00Z'))).toBe(
      'bang-xep-hang_20261210_0100.xlsx'
    )
  })
  it('safeCell', () => {
    expect(safeCell('=1+1')).toBe("'=1+1")
    expect(safeCell('@x')).toBe("'@x")
    expect(safeCell('Lớp 6A1')).toBe('Lớp 6A1')
  })
  it('sendXlsx', async () => {
    const app = Fastify()
    app.get('/x', (_req, reply) =>
      sendXlsx(reply, {
        base: 'bang-xep-hang',
        title: 'Bảng xếp hạng',
        columns: [
          { header: 'Lớp', value: (r: { n: string }) => r.n },
          { header: 'Điểm', value: (_r, i) => 10 - i }
        ],
        rows: [{ n: '6A1' }, { n: '=SUM(1)' }],
        now: new Date('2026-12-09T12:05:00Z')
      })
    )
    const res = await app.inject({ url: '/x' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet')
    expect(res.headers['content-disposition']).toContain('attachment')
    expect(res.headers['content-disposition']).toContain('bang-xep-hang_20261209_1905.xlsx')
    expect(res.headers['cache-control']).toBe('no-store')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    expect(ws.getCell(1, 1).value).toBe('Bảng xếp hạng')
    expect(ws.getRow(2).values).toEqual([undefined, 'STT', 'Lớp', 'Điểm'])
    expect(ws.getRow(3).values).toEqual([undefined, 1, '6A1', 10])
    expect(ws.getRow(4).values).toEqual([undefined, 2, "'=SUM(1)", 9])
  })
})
