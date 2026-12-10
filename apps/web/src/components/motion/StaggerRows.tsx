import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { loadGsap, MOTION } from '../../lib/motion'

/**
 * Cho các phần tử con khớp `selector` hiện so le mỗi khi `deps` đổi (bỏ qua lần đầu
 * nếu `skipFirst`). Không GSAP ⇒ không làm gì (trạng thái cuối giữ nguyên).
 */
export function useStaggerIn(
  ref: RefObject<HTMLElement | null>,
  deps: readonly unknown[],
  selector = ':scope > *',
  skipFirst = true
) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      if (skipFirst) return
    }
    let dead = false
    let tween: { kill(): void } | undefined
    void loadGsap().then((gsap) => {
      const root = ref.current
      if (!gsap || !root || dead) return
      const targets = Array.from(root.querySelectorAll(selector)).slice(0, 30)
      if (targets.length === 0) return
      tween = gsap.fromTo(
        targets,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.25,
          ease: MOTION.ease,
          stagger: 0.03,
          clearProps: 'opacity,transform'
        }
      )
    })
    return () => {
      dead = true
      tween?.kill()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** Bọc danh sách: mỗi con trực tiếp trượt vào so le khi `deps` đổi. */
export function StaggerRows({
  deps,
  selector,
  skipFirst = false,
  style,
  children
}: {
  deps: readonly unknown[]
  selector?: string
  skipFirst?: boolean
  style?: CSSProperties
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useStaggerIn(ref, deps, selector, skipFirst)
  return (
    <div ref={ref} style={style}>
      {children}
    </div>
  )
}
