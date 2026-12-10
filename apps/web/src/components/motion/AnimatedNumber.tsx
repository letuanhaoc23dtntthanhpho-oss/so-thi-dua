import { useEffect, useRef, useState } from 'react'
import { loadGsap, MOTION } from '../../lib/motion'

const fmt = (n: number, decimals: number) =>
  n.toLocaleString('vi-VN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

/** Số chạy tới giá trị mới (0,3 s); `flash` nháy nền cảnh báo 0,4 s. Không GSAP ⇒ hiện ngay. */
export function AnimatedNumber({
  value,
  decimals = 2,
  flash = false,
  className
}: {
  value: number
  decimals?: number
  flash?: boolean
  className?: string
}) {
  const [tweened, setTweened] = useState<number | null>(null)
  const spanRef = useRef<HTMLSpanElement>(null)
  const from = useRef(value)

  useEffect(() => {
    if (from.current === value) return
    let dead = false
    let tween: { kill(): void } | undefined
    void loadGsap().then((gsap) => {
      if (dead || !gsap) {
        if (!dead) from.current = value
        return
      }
      const state = { v: from.current }
      tween = gsap.to(state, {
        v: value,
        duration: MOTION.duration,
        ease: MOTION.ease,
        onUpdate: () => setTweened(state.v),
        onComplete: () => {
          from.current = value
          setTweened(null)
        }
      })
      if (flash && spanRef.current) {
        gsap.fromTo(
          spanRef.current,
          { backgroundColor: 'rgba(250,173,20,0.55)' },
          {
            backgroundColor: 'rgba(250,173,20,0)',
            duration: 0.4,
            ease: MOTION.ease,
            clearProps: 'backgroundColor'
          }
        )
      }
    })
    return () => {
      dead = true
      tween?.kill()
    }
  }, [value, flash])

  return (
    <span ref={spanRef} className={className} style={{ borderRadius: 4 }}>
      {fmt(tweened ?? value, decimals)}
    </span>
  )
}
