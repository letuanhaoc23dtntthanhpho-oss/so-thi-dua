import type { CSSProperties } from 'react'
import { ROBOT_SIZE } from './layout-for'

export type RobotMode = 'idle' | 'flying' | 'talking'

const PRIMARY = '#0369a1'
const CSS = `
@keyframes qne-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes qne-blink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes qne-flame{0%,100%{transform:scaleY(1);opacity:.95}50%{transform:scaleY(1.5);opacity:.7}}
@keyframes qne-talk{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1.2)}}
.qne-robot-idle .qne-robot-body{animation:qne-bob 2.4s ease-in-out infinite}
.qne-robot-eye{transform-box:fill-box;transform-origin:center;animation:qne-blink 4s infinite}
.qne-robot-flame{transform-box:fill-box;transform-origin:top center;animation:qne-flame .35s ease-in-out infinite}
.qne-robot-talking .qne-robot-mouth{transform-box:fill-box;transform-origin:center;animation:qne-talk .4s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.qne-robot *{animation:none !important}}
`

/**
 * Robot chibi tự vẽ (SVG gốc, xanh – trắng): đầu tròn có màn hình mặt, ăng-ten, thân xanh, tay trắng.
 * `idle` nhún nhẹ và chớp mắt; `flying` có lửa đẩy; `talking` mở/đóng miệng.
 */
export function RobotAvatar({
  mode,
  onClick,
  size = ROBOT_SIZE,
  style
}: {
  mode: RobotMode
  onClick?: () => void
  size?: number
  style?: CSSProperties
}) {
  const svg = (
    <svg
      viewBox="0 0 64 68"
      width={size}
      height={(size * 68) / 64}
      role="img"
      aria-label="Trợ lý robot"
      className={`qne-robot qne-robot-${mode}`}
      style={{ display: 'block', overflow: 'visible', ...style }}
    >
      <style>{CSS}</style>
      <ellipse cx="32" cy="66" rx="14" ry="2.5" fill="rgba(0,0,0,0.12)" />
      <g className="qne-robot-body">
        {mode === 'flying' && (
          <path className="qne-robot-flame" d="M26 59 Q32 74 38 59 Z" fill="#ffb703" />
        )}
        <line x1="32" y1="6" x2="32" y2="13" stroke={PRIMARY} strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="32" cy="5" r="3.2" fill={PRIMARY} />
        <rect x="20" y="45" width="24" height="14" rx="7" fill={PRIMARY} />
        <circle cx="32" cy="52" r="3" fill="#fff" />
        <circle cx="15" cy="52" r="4.5" fill="#fff" stroke={PRIMARY} strokeWidth="2" />
        <circle cx="49" cy="52" r="4.5" fill="#fff" stroke={PRIMARY} strokeWidth="2" />
        <rect
          x="9"
          y="13"
          width="46"
          height="34"
          rx="15"
          fill="#fff"
          stroke={PRIMARY}
          strokeWidth="3"
        />
        <rect x="15" y="20" width="34" height="20" rx="10" fill={PRIMARY} />
        <circle className="qne-robot-eye" cx="25" cy="28" r="3.6" fill="#fff" />
        <circle className="qne-robot-eye" cx="39" cy="28" r="3.6" fill="#fff" />
        <circle cx="20" cy="35" r="2" fill="#ff8fa3" />
        <circle cx="44" cy="35" r="2" fill="#ff8fa3" />
        <rect
          className="qne-robot-mouth"
          x="28.5"
          y="33"
          width="7"
          height="3.4"
          rx="1.7"
          fill="#fff"
        />
      </g>
    </svg>
  )
  if (!onClick) return <span style={{ display: 'inline-block', lineHeight: 0 }}>{svg}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Mở trợ lý robot"
      style={{
        border: 0,
        background: 'transparent',
        padding: 0,
        cursor: 'pointer',
        lineHeight: 0
      }}
    >
      {svg}
    </button>
  )
}
