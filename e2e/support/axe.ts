import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Mỗi mục phải ghi lý do cụ thể (vd lỗi nội tại của antd không sửa được từ ngoài). */
export const KNOWN_AXE_EXCLUSIONS: { id: string; selector?: string; reason: string }[] = []

export async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  return results.violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .filter(
      (v) =>
        !KNOWN_AXE_EXCLUSIONS.some(
          (x) =>
            x.id === v.id &&
            (!x.selector || v.nodes.some((n) => n.target.join(' ').includes(x.selector!)))
        )
    )
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => {
            const d = (n.any[0]?.data ?? {}) as {
              fgColor?: string
              bgColor?: string
              contrastRatio?: number
            }
            const extra = d.fgColor ? ` [${d.fgColor} on ${d.bgColor} = ${d.contrastRatio}]` : ''
            return n.target.join(' ') + extra
          })
          .slice(0, 3)
          .join(' | ')}`
    )
}

export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
}
