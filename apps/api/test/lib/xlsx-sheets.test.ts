import { describe, expect, it } from 'vitest'
import { deflateRawSync } from 'node:zlib'
import { canShowWholeSheets } from '../../src/lib/xlsx-sheets'

/** Dựng zip tối thiểu để thử các biến thể XML của workbook.xml. */
function zip(entries: Array<{ name: string; data: Buffer; method?: 0 | 8 }>): Uint8Array {
  const parts: Buffer[] = []
  const cds: Buffer[] = []
  let off = 0
  for (const e of entries) {
    const method = e.method ?? 8
    const body = method === 8 ? deflateRawSync(e.data) : e.data
    const name = Buffer.from(e.name)
    const loc = Buffer.alloc(30)
    loc.writeUInt32LE(0x04034b50, 0)
    loc.writeUInt16LE(method, 8)
    loc.writeUInt32LE(body.length, 18)
    loc.writeUInt32LE(e.data.length, 22)
    loc.writeUInt16LE(name.length, 26)
    parts.push(loc, name, body)
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(method, 10)
    cd.writeUInt32LE(body.length, 20)
    cd.writeUInt32LE(e.data.length, 24)
    cd.writeUInt16LE(name.length, 28)
    cd.writeUInt32LE(off, 42)
    cds.push(cd, name)
    off += 30 + name.length + body.length
  }
  const cdBuf = Buffer.concat(cds)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cdBuf.length, 12)
  end.writeUInt32LE(off, 16)
  return Buffer.concat([...parts, cdBuf, end])
}
const wb = (sheets: string) =>
  Buffer.from(
    `<?xml version="1.0"?><workbook xmlns="x" xmlns:r="r"><sheets>${sheets}</sheets></workbook>`
  )
const one = (xml: string, method?: 0 | 8) =>
  zip([{ name: 'xl/workbook.xml', data: wb(xml), method }])

describe('canShowWholeSheets (XML dựng tay)', () => {
  it('hỗ trợ method 0 và 8, nháy đơn/kép, tiền tố namespace', () => {
    expect(canShowWholeSheets(one('<sheet name="A" sheetId="1" r:id="rId1"/>'))).toBe(true)
    expect(canShowWholeSheets(one('<sheet name="A" sheetId="1" r:id="rId1"/>', 0))).toBe(true)
    expect(canShowWholeSheets(one("<sheet name='A' state='visible'/>"))).toBe(true)
    expect(canShowWholeSheets(one('<x:sheet name="A" state="visible"/>'))).toBe(true)
  })
  it('mọi giá trị state khác visible ⇒ false', () => {
    for (const st of ['hidden', 'veryHidden', 'Hidden', '', 'visibl']) {
      expect(canShowWholeSheets(one(`<sheet name="A" state="${st}"/>`)), st).toBe(false)
    }
    expect(canShowWholeSheets(one("<sheet name='A' state='hidden'/>"))).toBe(false)
    expect(canShowWholeSheets(one('<x:sheet name="A" x:state="hidden"/>'))).toBe(false)
    expect(canShowWholeSheets(one('<sheet name="A"/><sheet name="B" state="hidden"/>'))).toBe(false)
  })
  it('không đoán: tên sheet giả state, comment, CDATA, không có sheet', () => {
    expect(canShowWholeSheets(one('<sheet name=\'a state="visible"\' state="hidden"/>'))).toBe(
      false
    )
    expect(canShowWholeSheets(one('<!-- <sheet name="X"/> --><sheet name="A"/>'))).toBe(false)
    expect(canShowWholeSheets(one(''))).toBe(false)
    expect(canShowWholeSheets(one('<sheet name="A" state=hidden/>'))).toBe(false)
  })
  it('thiếu workbook.xml, trùng mục, tên lệch hoa thường ⇒ false', () => {
    const d = wb('<sheet name="A"/>')
    expect(canShowWholeSheets(zip([{ name: 'xl/other.xml', data: d }]))).toBe(false)
    expect(
      canShowWholeSheets(
        zip([
          { name: 'xl/workbook.xml', data: d },
          { name: 'xl/workbook.xml', data: wb('<sheet name="B" state="hidden"/>') }
        ])
      )
    ).toBe(false)
    expect(canShowWholeSheets(zip([{ name: 'XL/Workbook.xml', data: d }]))).toBe(false)
  })
  it('đã đặt vùng in ⇒ false (tôn trọng bố cục in của người soạn)', () => {
    const xml = (extra: string) =>
      Buffer.from(`<workbook><sheets><sheet name="A"/></sheets>${extra}</workbook>`)
    const one = (d: Buffer) => canShowWholeSheets(zip([{ name: 'xl/workbook.xml', data: d }]))
    expect(one(xml(''))).toBe(true)
    expect(
      one(
        xml(
          '<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">A!$A$1</definedName></definedNames>'
        )
      )
    ).toBe(false)
  })
  it('workbook.xml 1 MB dựng có chủ đích vẫn xử lý nhanh (không đứng tiến trình)', () => {
    const n = 1024 * 1024 - 64
    const fill = (u: string) => u.repeat(Math.floor(n / u.length))
    const samples = [
      fill('<sheet '),
      `<sheet ${fill('a')}>`,
      `<sheet ${fill('a ')}>`,
      `<sheet ${fill('a=')}>`,
      `<sheet ${fill('"')}`,
      `<sheet ${fill('a="b" ')}`,
      `<sheet a${fill(' ')}>`,
      fill('<a:sheet'),
      `<${fill('a.')}`
    ]
    for (const x of samples) {
      const t0 = performance.now()
      canShowWholeSheets(zip([{ name: 'xl/workbook.xml', data: Buffer.from(x) }]))
      expect(performance.now() - t0, x.slice(0, 16)).toBeLessThan(1000)
    }
  })
  it('workbook.xml quá 1 MB hoặc nén dối ⇒ false', () => {
    const big = Buffer.from(`<sheets>${' '.repeat(1024 * 1024 + 10)}<sheet name="A"/></sheets>`)
    expect(canShowWholeSheets(zip([{ name: 'xl/workbook.xml', data: big }]))).toBe(false)
  })
})
