import { expect, it } from 'vitest'
import {
  fitRenderScale,
  isUsablePage,
  needsHScroll,
  pageCssHeight,
  pageCssWidth,
  sliceList
} from '../../src/pages/academics/announcements/pdfLayout'

it('trang dưới 2pt hoặc không hữu hạn bị bỏ qua', () => {
  expect(isUsablePage({ w: 600, h: 0 })).toBe(false)
  expect(isUsablePage({ w: 1.9, h: 800 })).toBe(false)
  expect(isUsablePage({ w: NaN, h: 800 })).toBe(false)
  expect(isUsablePage(null)).toBe(false)
  expect(isUsablePage({ w: 2, h: 2 })).toBe(true)
})

it('bề rộng: PDF thường vừa khung; bảng rộng ×0,8; bảng hẹp min(khung, ×1,2)', () => {
  expect(pageCssWidth(600, 400, false)).toBe(400)
  // tkb1: 4130pt = 5506,7px > khung 800 ⇒ ×0,8
  expect(pageCssWidth(4130, 800, true)).toBe(Math.floor(4130 * (96 / 72) * 0.8))
  // 300pt = 400px, khung 800 ⇒ min(800, 480)
  expect(pageCssWidth(300, 800, true)).toBe(480)
  // 300pt, khung 450 ⇒ min(450, 480)
  expect(pageCssWidth(300, 450, true)).toBe(450)
})

it('chia lát tối đa 1600px, liền nhau, tổng bằng chiều cao', () => {
  expect(sliceList(1000)).toEqual([{ top: 0, height: 1000 }])
  expect(sliceList(1600)).toEqual([{ top: 0, height: 1600 }])
  const s = sliceList(4000)
  expect(s).toEqual([
    { top: 0, height: 1600 },
    { top: 1600, height: 1600 },
    { top: 3200, height: 800 }
  ])
  // long1: 578×75000pt, khung 400
  const h = pageCssHeight({ w: 578, h: 75000 }, 400)
  const all = sliceList(h)
  expect(all.reduce((n, x) => n + x.height, 0)).toBe(h)
  expect(Math.max(...all.map((x) => x.height))).toBeLessThanOrEqual(1600)
})

it('tỷ lệ vẽ bị chặn: diện tích ≤ 12 triệu, mỗi cạnh ≤ 16000', () => {
  expect(fitRenderScale(400, 500, 2)).toBe(2)
  for (const [w, h] of [
    [4400, 1600],
    [20000, 100],
    [400, 1600],
    [5000, 5000]
  ] as const) {
    const d = fitRenderScale(w, h, 3)
    expect(w * d * (h * d)).toBeLessThanOrEqual(12_000_000 + 1)
    expect(w * d).toBeLessThanOrEqual(16_000)
    expect(h * d).toBeLessThanOrEqual(16_000)
  }
})

it('cuộn ngang khi có trang rộng hơn khung', () => {
  expect(needsHScroll([400, 300], 400)).toBe(false)
  expect(needsHScroll([4400], 800)).toBe(true)
  expect(needsHScroll([4400], 0)).toBe(false)
})
