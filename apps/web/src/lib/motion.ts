type Gsap = typeof import('gsap').gsap

let cached: Promise<Gsap | null> | null = null

export const MOTION = { duration: 0.3, ease: 'power2.out' } as const

function motionDisabled(): boolean {
  if (import.meta.env.MODE === 'test') return true
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Tải GSAP khi cần (import động, không vào gói đầu). `null` khi test hoặc reduced-motion. */
export function loadGsap(): Promise<Gsap | null> {
  if (motionDisabled()) return Promise.resolve(null)
  cached ??= import('gsap').then((m) => m.gsap).catch(() => null)
  return cached
}
