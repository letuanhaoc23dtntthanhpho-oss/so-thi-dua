import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import type { PrismaClient } from '../../src/lib/prisma'
import { item, mkEval, setTotal } from './summary-fixtures'
import { buildWorld, NOW, type World } from './world'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
beforeAll(async () => {
  ;({ app, prisma, clock } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})

let w: World
beforeEach(async () => {
  await resetDb(prisma)
  clock.set(NOW)
  w = await buildWorld(app, prisma)
  await mkEval(prisma, w, w.gv1, '2026-10', 80)
  await mkEval(prisma, w, w.gv1, '2026-11', 90)
  await mkEval(prisma, w, w.gv2, '2026-11', 94)
})

type Res = { statusCode: number; headers: Record<string, unknown>; rawPayload: Buffer }
async function sheet(r: Res) {
  expect(r.statusCode).toBe(200)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(r.rawPayload as never)
  const ws = wb.worksheets[0]!
  const grid: unknown[][] = []
  ws.eachRow((row) => grid.push((row.values as unknown[]).slice(1)))
  return { ws, grid, header: grid[1] as string[], body: grid.slice(2) }
}

describe('xuất Excel', () => {
  it('tháng: mở lại được bằng exceljs, đúng tên file, chỉ dòng thuộc chuỗi của người xuất', async () => {
    const r = await w.leadA.api.get('/staff-eval/export/month?month=2026-11')
    expect(r.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    expect(r.headers['content-disposition']).toBe(
      'attachment; filename="danh-gia-thang-2026-11.xlsx"'
    )
    const s = await sheet(r)
    expect(s.header.slice(0, 5)).toEqual(['STT', 'Họ tên', 'Tổ', 'Vị trí', 'Trạng thái'])
    expect(s.header).toContain('Hiệu trưởng TC1')
    expect(s.header).toContain('Ghi chú')
    const names = s.body.map((row) => row[1])
    expect(names).toEqual(['GV Một']) // trưởng tổ A không thấy tổ 2, không thấy chính mình
    const row = s.body[0]!
    expect(row[4]).toBe('Đã duyệt')
    expect(row[9]).toBe(90)

    const all = await sheet(await w.ht.api.get('/staff-eval/export/month?month=2026-11'))
    expect(all.body.map((x) => x[1])).toContain('GV Hai')
    // lọc theo tổ
    const t2 = await sheet(
      await w.ht.api.get(`/staff-eval/export/month?month=2026-11&departmentId=${w.t2.id}`)
    )
    expect(t2.body.map((x) => x[1])).toEqual(['GV Hai', 'Trưởng tổ B']) // người chưa có phiếu vẫn có dòng
  })

  it('quý và năm: cột từng tháng, trung bình, kết quả đã chốt, lý do', async () => {
    expect(
      (
        await w.ht.api.post('/staff-eval/summaries/decide', {
          period: '2026-Q4',
          items: [item(w.gv1.user.id, 'COMPLETED', 85, 'Để rèn luyện thêm')],
          acceptOverQuota: false
        })
      ).statusCode
    ).toBe(204)
    const r = await w.ht.api.get('/staff-eval/export/summary?period=2026-Q4')
    expect(r.headers['content-disposition']).toBe('attachment; filename="xep-loai-2026-Q4.xlsx"')
    const s = await sheet(r)
    expect(s.header).toEqual([
      'STT',
      'Họ tên',
      'Tổ',
      'Vị trí',
      'Tháng 10/2026',
      'Tháng 11/2026',
      'Tháng 12/2026',
      'Trung bình',
      'Số tháng',
      'Mức theo điểm',
      'Kết quả',
      'Điểm lúc chốt',
      'Lý do',
      'Ghi chú'
    ])
    const gv1 = s.body.find((x) => x[1] === 'GV Một')!
    expect(gv1.slice(4, 9)).toEqual([80, 90, undefined, 85, 2])
    expect(gv1[9]).toBe('Hoàn thành tốt nhiệm vụ')
    expect(gv1[10]).toBe('Hoàn thành nhiệm vụ')
    expect(gv1[11]).toBe(85)
    expect(gv1[12]).toBe('Để rèn luyện thêm')
    expect(gv1[13] ?? null).toBeNull()
    // người chưa chốt: kết quả để trống
    expect(s.body.find((x) => x[1] === 'GV Hai')![10] ?? null).toBeNull()

    const leadOnly = await sheet(await w.leadB.api.get('/staff-eval/export/summary?period=2026-Q4'))
    expect(leadOnly.body.map((x) => x[1])).toEqual(['GV Hai'])

    const year = await sheet(await w.ht.api.get('/staff-eval/export/summary?period=2026'))
    expect(year.header).toContain('Tự xếp loại (năm)')
    expect(year.header).toContain('Tháng 01/2026')
    expect(
      (await w.ht.api.get('/staff-eval/export/summary?period=2026')).headers['content-disposition']
    ).toContain('xep-loai-2026.xlsx')
  })

  it('quý: ghi chú "Dữ liệu tháng đã đổi sau khi chốt" khi tháng được sửa sau khi chốt', async () => {
    const dec = await w.ht.api.post('/staff-eval/summaries/decide', {
      period: '2026-Q4',
      items: [item(w.gv1.user.id, 'GOOD', 85)],
      acceptOverQuota: false
    })
    expect(dec.statusCode).toBe(204)
    let s = await sheet(await w.ht.api.get('/staff-eval/export/summary?period=2026-Q4'))
    expect(s.body.find((x) => x[1] === 'GV Một')![13] ?? null).toBeNull()
    await setTotal(prisma, w.gv1.user.id, 70, '2026-11')
    s = await sheet(await w.ht.api.get('/staff-eval/export/summary?period=2026-Q4'))
    const row = s.body.find((x) => x[1] === 'GV Một')!
    expect(row[11]).toBe(85) // điểm lúc chốt
    expect(row[13]).toBe('Dữ liệu tháng đã đổi sau khi chốt')
  })

  it('chuỗi bắt đầu bằng = (và + - @) bị chặn thành công thức', async () => {
    await prisma.staffEvaluation.updateMany({
      where: { userId: w.gv1.user.id, month: '2026-11' },
      data: {
        fullName: '=HYPERLINK("http://x","bấm")',
        departmentName: '+Tổ lạ',
        positionName: '@vt'
      }
    })
    await prisma.staffEvaluation.updateMany({
      where: { userId: w.gv1.user.id, month: '2026-10' },
      data: { excludedReason: '-1+1' }
    })
    const m = await sheet(await w.ht.api.get('/staff-eval/export/month?month=2026-11'))
    const row = m.body.find((x) => String(x[1]).includes('HYPERLINK'))!
    expect(row[1]).toBe(`'=HYPERLINK("http://x","bấm")`)
    expect(row[2]).toBe("'+Tổ lạ")
    expect(row[3]).toBe("'@vt")
    // ô là chuỗi, không phải công thức
    const cell = m.ws.getCell(3 + m.body.indexOf(row), 2)
    expect(cell.type).toBe(ExcelJS.ValueType.String)

    const o = await sheet(await w.ht.api.get('/staff-eval/export/month?month=2026-10'))
    expect(
      String(o.body.find((x) => x[1] !== undefined && String(x[1]).includes('GV'))?.[11])
    ).toContain('Không đánh giá')

    const q = await sheet(await w.ht.api.get('/staff-eval/export/summary?period=2026-Q4'))
    expect(q.body.map((x) => x[1])).toContain(`'=HYPERLINK("http://x","bấm")`)
  })

  it('tham số sai bị từ chối', async () => {
    expect((await w.ht.api.get('/staff-eval/export/month?month=2026-13')).statusCode).toBe(400)
    expect((await w.ht.api.get('/staff-eval/export/summary?period=abc')).statusCode).toBe(400)
  })
})
