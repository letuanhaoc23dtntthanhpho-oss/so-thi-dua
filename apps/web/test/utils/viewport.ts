/** Mock `window.matchMedia` theo chiều rộng và breakpoint antd (xs<576, sm≥576, md≥768, lg≥992, xl≥1200, xxl≥1600). */
export function setViewport(width: number): void {
  const matches = (query: string): boolean => {
    const min = /\(min-width:\s*(\d+(?:\.\d+)?)px\)/.exec(query)
    const max = /\(max-width:\s*(\d+(?:\.\d+)?)px\)/.exec(query)
    if (min?.[1] && width < Number(min[1])) return false
    if (max?.[1] && width > Number(max[1])) return false
    return true
  }
  window.matchMedia = ((query: string) => ({
    matches: matches(query),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false
  })) as typeof window.matchMedia
}
