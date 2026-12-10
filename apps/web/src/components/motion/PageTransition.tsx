import { useEffect, useRef, type ReactNode } from 'react'
import { loadGsap, MOTION } from '../../lib/motion'

/** Hiệu ứng mờ + trượt nhẹ lên mỗi khi `routeKey` đổi. Không chặn thao tác. */
export function PageTransition({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    let tween: { kill(): void } | undefined
    let dead = false
    void loadGsap().then((gsap) => {
      const el = ref.current
      if (!gsap || !el || dead) return
      tween = gsap.fromTo(
        el,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.25, ease: MOTION.ease, clearProps: 'opacity,transform' }
      )
    })
    return () => {
      dead = true
      tween?.kill()
    }
  }, [routeKey])
  return <div ref={ref}>{children}</div>
}
