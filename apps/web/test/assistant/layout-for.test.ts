import { describe, expect, it } from 'vitest'
import { layoutFor, ROBOT_SIZE } from '../../src/assistant/layout-for'

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height
})
const VW = 1000
const VH = 700

describe('layoutFor', () => {
  it('không có phần tử → thẻ ở góc phải dưới', () => {
    const l = layoutFor(null, VW, VH)
    expect(l.card.side).toBe('corner')
  })

  it('phần tử ở nửa trên → thẻ nằm dưới phần tử', () => {
    const l = layoutFor(rect(400, 100, 120, 40), VW, VH)
    expect(l.card.side).toBe('below')
    expect(l.card.top).toBe(100 + 40 + 12)
  })

  it('phần tử ở nửa dưới → thẻ nằm trên phần tử (neo theo bottom)', () => {
    const l = layoutFor(rect(400, 600, 120, 40), VW, VH)
    expect(l.card.side).toBe('above')
    expect(l.card.bottom).toBe(VH - (600 - 12))
  })

  it('robot đứng bên trái phần tử nếu đủ chỗ, bên phải nếu sát mép trái', () => {
    const mid = layoutFor(rect(400, 100, 120, 40), VW, VH)
    expect(mid.robot.x).toBe(400 - ROBOT_SIZE - 8)
    const edge = layoutFor(rect(10, 100, 120, 40), VW, VH)
    expect(edge.robot.x).toBe(10 + 120 + 8)
  })

  it('luôn nằm trong màn hình', () => {
    for (const r of [rect(-50, -20, 80, 30), rect(960, 690, 80, 30), rect(0, 0, VW, VH)]) {
      const l = layoutFor(r, VW, VH)
      expect(l.robot.x).toBeGreaterThanOrEqual(0)
      expect(l.robot.y).toBeGreaterThanOrEqual(0)
      expect(l.robot.x + ROBOT_SIZE).toBeLessThanOrEqual(VW)
      expect(l.robot.y + ROBOT_SIZE).toBeLessThanOrEqual(VH)
      expect(l.card.left).toBeGreaterThanOrEqual(0)
      expect(l.card.left + l.card.width).toBeLessThanOrEqual(VW)
    }
  })

  it('màn hình hẹp: thẻ không rộng quá màn hình', () => {
    expect(layoutFor(rect(10, 100, 100, 40), 320, 640).card.width).toBe(320 - 16)
  })

  describe('điều khoản xổ danh sách (avoidBelow)', () => {
    it('phần tử ở nửa trên (đủ chỗ dưới) vẫn đặt thẻ phía trên khi có chỗ', () => {
      const l = layoutFor(rect(400, 300, 200, 32), VW, VH, 0, true)
      expect(l.card.side).toBe('above')
      expect(l.card.bottom).toBe(VH - (300 - 12))
    })

    it('sát mép trên (không đủ chỗ phía trên) → thẻ sang bên cạnh, không bao giờ nằm dưới', () => {
      const r = rect(300, 60, 200, 32)
      const l = layoutFor(r, VW, VH, 0, true)
      expect(l.card.side).toBe('beside')
      expect(l.card.top).toBeLessThan(r.bottom)
      expect(l.card.left).toBeGreaterThanOrEqual(r.right)
    })

    it('hết chỗ bên phải → sang bên trái', () => {
      const r = rect(VW - 220, 60, 200, 32)
      const l = layoutFor(r, VW, VH, 0, true)
      expect(l.card.side).toBe('beside')
      expect(l.card.left + l.card.width).toBeLessThanOrEqual(r.left)
    })

    it('điện thoại hẹp, không có chỗ bên cạnh → vẫn ở phía trên, không ở dưới', () => {
      const l = layoutFor(rect(8, 60, 350, 32), 375, 700, 56, true)
      expect(l.card.side).toBe('above')
    })

    it('không đặt avoidBelow thì hành vi cũ giữ nguyên', () => {
      expect(layoutFor(rect(400, 100, 120, 40), VW, VH).card.side).toBe('below')
    })
  })
})
