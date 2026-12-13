import type { CSSProperties, ReactNode } from 'react'
import { theme } from 'antd'
import {
  DAY_SESSION_LABEL,
  TIMETABLE_DAYS,
  TIMETABLE_GRID_ROWS,
  dayOfWeekLabel,
  vnDayKey
} from '@sotd/shared'

/** Thứ hôm nay theo giờ VN (2..7); Chủ nhật ⇒ Thứ 2. */
export function todayDayOfWeek(): number {
  const d = new Date(`${vnDayKey(new Date())}T00:00:00Z`).getUTCDay()
  return d === 0 ? 2 : d + 1
}

/** Nền cột hôm nay: xanh lá nhạt (antd green-2), đủ tương phản với chữ đen. */
const TODAY_BG = '#d9f7be'

const CELL_LINE = '#000'
/** Cột cuối bỏ kẻ phải vì đã có viền khung ngay bên cạnh. */
const LAST_DAY = TIMETABLE_DAYS[TIMETABLE_DAYS.length - 1]

export const SESSION_COL_W = 44
export const PERIOD_COL_W = 48
export const CELL_H = 56

/** Số tiết (rowSpan) nếu hàng `row` là hàng đầu của buổi, ngược lại `0`. */
export function sessionSpan(row: number): number {
  const r = TIMETABLE_GRID_ROWS[row]
  if (!r || TIMETABLE_GRID_ROWS[row - 1]?.session === r.session) return 0
  return TIMETABLE_GRID_ROWS.filter((x) => x.session === r.session).length
}

/** Hàng đầu của buổi Chiều (ranh giới Sáng / Chiều). */
export function startsNewSession(row: number): boolean {
  return row > 0 && sessionSpan(row) > 0
}

/** Style dùng chung cho bảng xem và bảng sửa (chỉ dùng token theme antd). */
export function useGridStyles() {
  const { token } = theme.useToken()
  const today = todayDayOfWeek()
  const line = `1px solid ${token.colorBorderSecondary}`
  /** Đường kẻ ngang và dọc giữa các ô: đen để dễ dò hàng, cột. */
  const cellLine = `1px solid ${CELL_LINE}`
  const frame: CSSProperties = {
    overflow: 'auto',
    maxHeight: 'calc(100vh - 240px)',
    border: cellLine,
    borderRadius: token.borderRadiusLG,
    boxShadow: token.boxShadowTertiary,
    background: token.colorBgContainer
  }
  const table: CSSProperties = {
    borderCollapse: 'separate',
    borderSpacing: 0,
    width: '100%',
    minWidth: 640,
    tableLayout: 'fixed'
  }
  const headCell = (day?: number): CSSProperties => ({
    position: 'sticky',
    top: 0,
    zIndex: 3,
    padding: '10px 6px',
    textAlign: 'center',
    fontWeight: 600,
    // Chỉ hàng tiêu đề có màu; cột hôm nay màu xanh lá (D-104).
    background: day === today ? token.colorSuccess : token.colorPrimary,
    color: token.colorWhite,
    borderBottom: line,
    borderRight: day === LAST_DAY ? 'none' : line
  })
  /**
   * Đường phân cách đậm màu chủ đạo ở cạnh trên hàng đầu buổi Chiều; hàng cuối mỗi buổi bỏ
   * kẻ đen để không chồng lên đường này hoặc viền khung. `span`: số hàng ô chiếm (ô Buổi gộp nhiều hàng).
   */
  const sessionDivider = (row: number, span = 1): CSSProperties => ({
    ...(startsNewSession(row) ? { borderTop: `3px solid ${token.colorPrimary}` } : {}),
    ...(startsNewSession(row + span) || row + span === TIMETABLE_GRID_ROWS.length
      ? { borderBottom: 'none' }
      : {})
  })
  const sideCell = (session: string, left: number, width: number): CSSProperties => ({
    position: 'sticky',
    left,
    zIndex: 2,
    width,
    textAlign: 'center',
    verticalAlign: 'middle',
    fontWeight: 600,
    background: token.colorBgContainer,
    borderBottom: cellLine,
    borderRight: cellLine
  })
  const bodyCell = (session: string, day: number): CSSProperties => ({
    position: 'relative',
    height: CELL_H,
    padding: '4px 8px',
    verticalAlign: 'middle',
    overflow: 'hidden',
    background: day === today ? TODAY_BG : token.colorBgContainer,
    borderBottom: cellLine,
    borderRight: day === LAST_DAY ? 'none' : cellLine
  })
  return { token, frame, table, headCell, sideCell, bodyCell, sessionDivider, cellLine }
}

export type GridStyles = ReturnType<typeof useGridStyles>

export function GridHead({ styles }: { styles: GridStyles }) {
  return (
    <thead>
      <tr>
        <th style={{ ...styles.headCell(), left: 0, zIndex: 4, width: SESSION_COL_W }}>Buổi</th>
        <th style={{ ...styles.headCell(), left: SESSION_COL_W, zIndex: 4, width: PERIOD_COL_W }}>
          Tiết
        </th>
        {TIMETABLE_DAYS.map((d) => (
          <th key={d} style={styles.headCell(d)}>
            {dayOfWeekLabel(d)}
          </th>
        ))}
      </tr>
    </thead>
  )
}

/** Hai ô đầu hàng: Buổi (gộp rowSpan theo buổi) + Tiết. */
export function RowHeads({ row, styles }: { row: number; styles: GridStyles }): ReactNode {
  const r = TIMETABLE_GRID_ROWS[row]
  if (!r) return null
  const span = sessionSpan(row)
  return (
    <>
      {span > 0 && (
        <td
          rowSpan={span}
          style={{
            ...styles.sideCell(r.session, 0, SESSION_COL_W),
            ...styles.sessionDivider(row, span)
          }}
        >
          <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
            {DAY_SESSION_LABEL[r.session]}
          </span>
        </td>
      )}
      <td
        style={{
          ...styles.sideCell(r.session, SESSION_COL_W, PERIOD_COL_W),
          ...styles.sessionDivider(row),
          fontWeight: 400,
          color: styles.token.colorTextSecondary
        }}
      >
        {r.period}
      </td>
    </>
  )
}
