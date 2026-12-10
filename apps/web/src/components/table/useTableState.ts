import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import {
  DEFAULT_PAGE_SIZE as TABLE_DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS as TABLE_PAGE_SIZE_OPTIONS
} from '@sotd/shared'

export type FilterValues = Record<string, string | undefined>

export interface TableState<F extends FilterValues> {
  /** Bộ lọc đã áp dụng (đọc từ URL, thiếu thì lấy mặc định). */
  filters: F
  page: number
  pageSize: number
  apply(next: F): void
  reset(): void
  setPage(page: number, pageSize: number): void
  /** Bộ lọc khác rỗng + page + pageSize (cho query API). */
  params: Record<string, string>
  /** Bộ lọc khác rỗng (cho export). */
  filterParams: Record<string, string>
}

function positiveInt(raw: string | null, fallback: number): number {
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 ? n : fallback
}

/** Trạng thái bảng đồng bộ với URL: bộ lọc chỉ đổi khi `apply`/`reset`, không theo ô đang gõ. */
export function useTableState<F extends FilterValues>(defaults: F): TableState<F> {
  const [search, setSearch] = useSearchParams()
  const defaultsKey = JSON.stringify(defaults)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableDefaults = useMemo(() => defaults, [defaultsKey])

  const filters = useMemo(() => {
    const out: FilterValues = {}
    for (const key of Object.keys(stableDefaults)) {
      out[key] = search.has(key) ? (search.get(key) ?? '') : stableDefaults[key]
    }
    return out as F
  }, [search, stableDefaults])

  const rawSize = positiveInt(search.get('pageSize'), TABLE_DEFAULT_PAGE_SIZE)
  const pageSize = (TABLE_PAGE_SIZE_OPTIONS as readonly number[]).includes(rawSize)
    ? rawSize
    : TABLE_DEFAULT_PAGE_SIZE
  const page = positiveInt(search.get('page'), 1)

  const write = useCallback(
    (values: F, nextPage: number, nextSize: number) => {
      const next = new URLSearchParams()
      for (const key of Object.keys(stableDefaults)) {
        const v = values[key] ?? ''
        const d = stableDefaults[key] ?? ''
        // Giữ chuỗi rỗng trên URL khi mặc định không rỗng (người dùng chủ động xóa).
        if (v !== '' || d !== '') next.set(key, v)
      }
      next.set('page', String(nextPage))
      next.set('pageSize', String(nextSize))
      setSearch(next)
    },
    [setSearch, stableDefaults]
  )

  const apply = useCallback((next: F) => write(next, 1, pageSize), [write, pageSize])
  const reset = useCallback(
    () => write(stableDefaults, 1, pageSize),
    [write, stableDefaults, pageSize]
  )
  const setPage = useCallback(
    (nextPage: number, nextSize: number) =>
      write(filters, nextSize === pageSize ? nextPage : 1, nextSize),
    [write, filters, pageSize]
  )

  const filterParams = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== '') out[k] = v
    return out
  }, [filters])
  const params = useMemo(
    () => ({ ...filterParams, page: String(page), pageSize: String(pageSize) }),
    [filterParams, page, pageSize]
  )

  return { filters, page, pageSize, apply, reset, setPage, params, filterParams }
}
