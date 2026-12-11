export const ROBOT_SIZE = 56
const GAP = 8
const CARD_GAP = 12
const CARD_MAX_WIDTH = 340
const CARD_EST_HEIGHT = 190

export type RectLike = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export type TourLayout = {
  robot: { x: number; y: number }
  card: {
    side: 'below' | 'above' | 'beside' | 'corner'
    left: number
    width: number
    top?: number
    bottom?: number
  }
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), Math.max(lo, hi))

/** Vị trí góc phải dưới của robot khi rảnh (trên thanh điều hướng dưới của điện thoại). */
export function idleRobotPosition(
  vw: number,
  vh: number,
  bottomOffset: number
): { x: number; y: number } {
  return { x: vw - ROBOT_SIZE - 16, y: vh - ROBOT_SIZE - 16 - bottomOffset }
}

/**
 * Chỗ đặt robot và thẻ bước quanh một phần tử. Robot đứng cạnh phần tử (trái, nếu hết chỗ thì phải),
 * thẻ nằm phía có nhiều chỗ hơn (dưới hoặc trên). `rect = null` → thẻ ở góc phải dưới.
 */
export function layoutFor(
  rect: RectLike | null,
  vw: number,
  vh: number,
  bottomOffset = 0,
  /** Phần tử xổ danh sách xuống (antd Select/Picker...): không đặt thẻ ở dưới để khỏi che danh sách. */
  avoidBelow = false
): TourLayout {
  const width = Math.min(CARD_MAX_WIDTH, vw - 16)
  if (!rect) {
    return {
      robot: idleRobotPosition(vw, vh, bottomOffset),
      card: {
        side: 'corner',
        left: vw - width - 8,
        width,
        bottom: ROBOT_SIZE + 24 + bottomOffset
      }
    }
  }
  const maxX = vw - ROBOT_SIZE - GAP
  const maxY = vh - ROBOT_SIZE - GAP
  const below = vh - rect.bottom - CARD_GAP - bottomOffset
  const above = rect.top - CARD_GAP
  let side: 'below' | 'above' | 'beside' =
    !avoidBelow && (below >= CARD_EST_HEIGHT || below >= above) ? 'below' : 'above'
  // Không đủ chỗ phía trên cho phần tử xổ danh sách: đặt thẻ sang bên cạnh (nếu có chỗ).
  let besideLeft: number | null = null
  if (avoidBelow && above < CARD_EST_HEIGHT) {
    if (vw - rect.right - CARD_GAP - GAP >= width) besideLeft = rect.right + CARD_GAP
    else if (rect.left - CARD_GAP - GAP >= width) besideLeft = rect.left - CARD_GAP - width
    if (besideLeft !== null) side = 'beside'
  }
  const card: TourLayout['card'] =
    side === 'beside'
      ? {
          side,
          left: besideLeft!,
          width,
          top: clamp(rect.top, GAP, vh - CARD_EST_HEIGHT - bottomOffset)
        }
      : {
          side,
          left: clamp(rect.left, GAP, vw - width - GAP),
          width,
          ...(side === 'below'
            ? { top: Math.min(rect.bottom + CARD_GAP, vh - CARD_EST_HEIGHT - bottomOffset) }
            : { bottom: Math.max(vh - (rect.top - CARD_GAP), GAP) })
        }
  let x: number
  let y: number
  if (side === 'beside') {
    // Thẻ chiếm một bên của phần tử: robot đứng phía trên phần tử.
    x = clamp(rect.left, GAP, maxX)
    y = clamp(rect.top - ROBOT_SIZE - GAP, GAP, maxY)
  } else if (rect.left - ROBOT_SIZE - GAP >= GAP) {
    x = rect.left - ROBOT_SIZE - GAP
    y = clamp(rect.top, GAP, maxY)
  } else if (rect.right + ROBOT_SIZE + GAP <= vw - GAP) {
    x = rect.right + GAP
    y = clamp(rect.top, GAP, maxY)
  } else {
    x = clamp(rect.left, GAP, maxX)
    y = clamp(side === 'below' ? rect.top - ROBOT_SIZE - GAP : rect.bottom + GAP, GAP, maxY)
  }
  return { robot: { x: clamp(x, 0, maxX + GAP), y: clamp(y, 0, maxY + GAP) }, card }
}
