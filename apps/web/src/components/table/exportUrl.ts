/** URL tải Excel theo bộ lọc ĐÃ áp dụng (truyền `filterParams` của `useTableState`, không phải ô đang gõ). */
export function exportUrl(path: string, filterParams: Record<string, string>): string {
  const qs = new URLSearchParams(filterParams).toString()
  return `/api/v1${path}${qs ? `?${qs}` : ''}`
}
