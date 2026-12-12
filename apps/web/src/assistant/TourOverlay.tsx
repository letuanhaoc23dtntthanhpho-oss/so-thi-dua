import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { GUIDE_TARGETS, guideRouteMatches, type GuideStep } from '@sotd/shared'
import { BOTTOM_NAV_HEIGHT } from '../layouts/layout-constants'
import {
  findTarget,
  highlightBox,
  isDropdownControl,
  isDropdownOpen,
  isTextEntry,
  isVisible,
  waitForTarget,
  TARGET_WAIT_MS
} from './find-target'
import { idleRobotPosition, layoutFor, type RectLike } from './layout-for'
import { RobotAvatar } from './RobotAvatar'
import { StepCard } from './StepCard'
import { tourStore } from './tour-store'
import { useTour } from './useTour'

/** Trên Modal/Drawer/Popover của antd (1000–1070) nhưng dưới thông báo nổi (2010+). */
export const TOUR_Z_INDEX = 2000
export const ADVANCE_DELAY_MS = 300
const FLIGHT_MS = 600

type Status = 'searching' | 'found' | 'missing'

const MOBILE_MAX_WIDTH = 767
const bottomOffset = (): number => (window.innerWidth <= MOBILE_MAX_WIDTH ? BOTTOM_NAV_HEIGHT : 0)

const STYLE = `
@keyframes qne-pulse{0%,100%{box-shadow:0 0 0 3px rgba(3,105,161,.28),0 0 14px 2px rgba(3,105,161,.35)}50%{box-shadow:0 0 0 7px rgba(3,105,161,.12),0 0 22px 6px rgba(3,105,161,.3)}}
@keyframes qne-card-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.qne-tour-highlight{animation:qne-pulse 1.6s ease-in-out infinite}
.qne-tour-card{animation:qne-card-in .25s ease-out both}
@media (prefers-reduced-motion:reduce){.qne-tour-highlight,.qne-tour-card{animation:none !important}.qne-tour-robot{transition:none !important}}
`

const sameRect = (a: RectLike | null, b: RectLike | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height)

const toRect = (r: DOMRect): RectLike => ({
  left: r.left,
  top: r.top,
  right: r.right,
  bottom: r.bottom,
  width: r.width,
  height: r.height
})

function TourRun({ steps, index }: { steps: GuideStep[]; index: number }) {
  const step = steps[index]!
  const next = steps[index + 1]
  const def = GUIDE_TARGETS[step.target]
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pathRef = useRef(pathname)
  pathRef.current = pathname
  const [status, setStatus] = useState<Status>('searching')
  const [found, setFound] = useState<HTMLElement | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [rect, setRect] = useState<RectLike | null>(null)
  const [moving, setMoving] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const navigatedFor = useRef<string>('')
  const foundRef = useRef<HTMLElement | null>(null)
  foundRef.current = found

  // 1) Sang đúng trang rồi chờ phần tử xuất hiện (xuyên trang, xuyên hộp thoại).
  useEffect(() => {
    setFound(null)
    setRect(null)
    setStatus('searching')
    const key = `${index}:${step.target}`
    if (
      def.route &&
      !guideRouteMatches(pathRef.current, def.route) &&
      navigatedFor.current !== key
    ) {
      navigatedFor.current = key
      void navigate(def.route)
    }
    const ac = new AbortController()
    void waitForTarget(step.target, step.text, TARGET_WAIT_MS, ac.signal).then((el) => {
      if (ac.signal.aborted) return
      if (!el) return setStatus('missing')
      // Mở nhóm menu / nút "Thêm" mà bước kế đã thấy sẵn (menu máy tính đang mở): bỏ qua, kẻo bấm vào nhóm làm nó đóng lại.
      if (
        (step.target === 'nav.discipline' || step.target === 'nav.more') &&
        next &&
        findTarget(next.target, next.text)
      ) {
        tourStore.next()
        return
      }
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' })
      setFound(el)
      setStatus('found')
    })
    return () => ac.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, attempt])

  // 2) Theo dõi vị trí phần tử (cuộn, đổi cỡ, hộp thoại đang trượt vào); mất phần tử thì tìm lại.
  useEffect(() => {
    if (!found) return
    let frame = 0
    let stopped = false
    const measure = () => {
      if (stopped) return
      if (!isVisible(found)) {
        setAttempt((a) => a + 1)
        return
      }
      const r = toRect(highlightBox(found).getBoundingClientRect())
      setRect((prev) => (sameRect(prev, r) ? prev : r))
      setDropdownOpen(isDropdownOpen())
      setVp((prev) =>
        prev.w === window.innerWidth && prev.h === window.innerHeight
          ? prev
          : { w: window.innerWidth, h: window.innerHeight }
      )
      frame = requestAnimationFrame(measure)
    }
    measure()
    const onChange = () => {
      if (isVisible(found)) setRect(toRect(highlightBox(found).getBoundingClientRect()))
    }
    window.addEventListener('resize', onChange)
    window.addEventListener('scroll', onChange, true)
    const ro = new ResizeObserver(onChange)
    ro.observe(highlightBox(found))
    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onChange)
      window.removeEventListener('scroll', onChange, true)
      ro.disconnect()
    }
  }, [found])

  // 3) Bấm đúng phần tử → sang bước sau sau 300 ms (ô nhập liệu thì chờ người dùng gõ xong, bấm "Tiếp theo").
  useEffect(() => {
    if (!found) return
    const onClick = (e: MouseEvent) => {
      const el = foundRef.current
      if (!el || !(e.target instanceof Node)) return
      const box = highlightBox(el)
      if (!box.contains(e.target)) return
      if (isTextEntry(box)) return
      clickedTarget.current = true
      clearTimeout(advanceTimer.current)
      advanceTimer.current = setTimeout(() => tourStore.next(), ADVANCE_DELAY_MS)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [found])
  useEffect(() => () => clearTimeout(advanceTimer.current), [index])

  // 4) Esc kết thúc; tự bấm sang trang ngoài lộ trình cũng kết thúc.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tourStore.stop()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const startPath = useRef(pathname)
  // Bấm đúng phần tử mà gây đổi trang (vd. link menu) là đúng lộ trình, không được dừng tour.
  const clickedTarget = useRef(false)
  useEffect(() => {
    clickedTarget.current = false
  }, [index])
  useEffect(() => {
    if (pathname === startPath.current) return
    startPath.current = pathname
    if (clickedTarget.current) return
    const onRoute = def.route === null ? false : guideRouteMatches(pathname, def.route)
    const nextRoute = next ? GUIDE_TARGETS[next.target].route : undefined
    const onNext = next ? nextRoute === null || guideRouteMatches(pathname, nextRoute!) : false
    if (!onRoute && !onNext) tourStore.stop()
  }, [pathname, def.route, next])

  // 5) Robot bay: vị trí đổi → CSS transition; bay xong chuyển sang "nói".
  const avoidBelow = found !== null && isDropdownControl(highlightBox(found))
  const layout = layoutFor(rect, vp.w, vp.h, bottomOffset(), avoidBelow)
  const [spawn] = useState(() =>
    idleRobotPosition(window.innerWidth, window.innerHeight, bottomOffset())
  )
  const [placed, setPlaced] = useState(false)
  useLayoutEffect(() => {
    const t = setTimeout(() => setPlaced(true), 20)
    return () => clearTimeout(t)
  }, [])
  const robotX = placed ? layout.robot.x : spawn.x
  const robotY = placed ? layout.robot.y : spawn.y
  useEffect(() => {
    setMoving(true)
    const t = setTimeout(() => setMoving(false), FLIGHT_MS + 80)
    return () => clearTimeout(t)
  }, [robotX, robotY])

  const card = layout.card
  return (
    <div data-testid="tour-root" style={{ pointerEvents: 'none' }}>
      <style>{STYLE}</style>
      {rect && status === 'found' && (
        <div
          data-testid="tour-highlight"
          className="qne-tour-highlight"
          aria-hidden="true"
          style={{
            position: 'fixed',
            zIndex: TOUR_Z_INDEX,
            left: rect.left - 4,
            top: rect.top - 4,
            width: rect.width + 8,
            height: rect.height + 8,
            border: '3px solid #0369a1',
            borderRadius: 10,
            pointerEvents: 'none'
          }}
        />
      )}
      <div
        data-testid="tour-robot"
        className="qne-tour-robot"
        style={{
          position: 'fixed',
          zIndex: TOUR_Z_INDEX + 1,
          left: 0,
          top: 0,
          transform: `translate(${robotX}px, ${robotY}px)`,
          transition: placed ? `transform ${FLIGHT_MS}ms cubic-bezier(.22,1,.36,1)` : 'none',
          pointerEvents: 'none'
        }}
      >
        <RobotAvatar mode={moving ? 'flying' : 'talking'} />
      </div>
      <div
        data-testid="tour-card"
        className="qne-tour-card"
        style={{
          position: 'fixed',
          zIndex: TOUR_Z_INDEX + 1,
          left: card.left,
          width: card.width,
          ...(card.top !== undefined ? { top: card.top } : {}),
          ...(card.bottom !== undefined ? { bottom: card.bottom } : {}),
          background: '#fff',
          border: '1px solid rgba(3,105,161,0.35)',
          borderRadius: 12,
          boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
          padding: 12,
          pointerEvents: 'none',
          // Danh sách xổ của antd đang mở: thẻ mờ đi và không nhận chuột để không che/chặn các lựa chọn.
          opacity: dropdownOpen ? 0.3 : 1,
          transition: 'opacity .15s'
        }}
      >
        <StepCard
          passive={dropdownOpen}
          step={step}
          index={index}
          total={steps.length}
          status={status}
          onSkipAll={() => tourStore.stop()}
          onPrev={() => tourStore.prev()}
          onNext={() => tourStore.next()}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      </div>
    </div>
  )
}

/** Lớp chạy tour: đặt ở route gốc. Không chặn thao tác của người dùng (viền `pointer-events: none`). */
export function TourOverlay() {
  const { active, steps, index, runId } = useTour()
  if (!active || !steps[index]) return null
  return <TourRun key={runId} steps={steps} index={index} />
}
