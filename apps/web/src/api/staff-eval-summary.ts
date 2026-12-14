import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  MyStaffEvalAppealsDto,
  Paged,
  PeriodSettingDto,
  StaffEvalAppealCreateInput,
  StaffEvalAppealDto,
  StaffEvalAppealResolveInput,
  StaffEvalRank,
  StaffEvalSummariesDto,
  StaffEvalYearDto,
  SummaryDecideInput
} from '@sotd/shared'
import { apiFetch } from './client'
import { STAFF_EVAL_KEY } from './staff-eval'

// Xếp loại quý, năm và kiến nghị (D-126).

const K = STAFF_EVAL_KEY
const BASE = '/staff-eval'
const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v)
  return p.toString()
}

/** Mọi thao tác ghi làm tươi lại mọi dữ liệu đánh giá (trung bình, mức, kiến nghị ảnh hưởng lẫn nhau). */
function useWrite<I, O>(fn: (i: I) => Promise<O>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: K })
  })
}
const send = <O>(method: string, path: string, body?: unknown) =>
  apiFetch<O>(`${BASE}${path}`, { method, ...(body === undefined ? {} : { body }) })

export function useSummaries(period: string, departmentId: string | undefined) {
  return useQuery({
    queryKey: [...K, 'summaries', period, departmentId ?? ''],
    queryFn: () =>
      apiFetch<StaffEvalSummariesDto>(`${BASE}/summaries?${qs({ period, departmentId })}`),
    placeholderData: keepPreviousData
  })
}

export const yearQuery = (year: string, userId?: string) => ({
  queryKey: [...K, 'year', year, userId ?? 'mine'],
  queryFn: () =>
    apiFetch<StaffEvalYearDto>(
      `${BASE}/summaries/${userId ? `person/${userId}` : 'mine'}?${qs({ year })}`
    )
})
export function useYear(year: string, userId?: string) {
  return useQuery(yearQuery(year, userId))
}

export const useDecide = () =>
  useWrite((i: SummaryDecideInput) => send<void>('POST', '/summaries/decide', i))
export const useUndecide = () =>
  useWrite((i: { period: string; userId: string; reason: string }) =>
    send<void>('POST', '/summaries/undecide', i)
  )
export const useSelfRank = () =>
  useWrite((i: { year: string; rank: StaffEvalRank }) => send<void>('PUT', '/summaries/self', i))
export const useSavePeriod = () =>
  useWrite(({ period, ...body }: PeriodSettingDto & { period: string }) =>
    send<void>('PUT', `/periods/${period}`, body)
  )

/** Tải trực tiếp bằng cookie phiên. */
export const monthExportUrl = (month: string, departmentId?: string) =>
  `/api/v1${BASE}/export/month?${qs({ month, departmentId })}`
export const summaryExportUrl = (period: string, departmentId?: string) =>
  `/api/v1${BASE}/export/summary?${qs({ period, departmentId })}`

export function useMyAppeals(enabled = true) {
  return useQuery({
    queryKey: [...K, 'appeals', 'mine'],
    queryFn: () => apiFetch<MyStaffEvalAppealsDto>(`${BASE}/appeals/mine`),
    enabled
  })
}
export function useAppeals(status: 'OPEN' | 'ALL', page: number, pageSize: number) {
  return useQuery({
    queryKey: [...K, 'appeals', status, page, pageSize],
    queryFn: () =>
      apiFetch<Paged<StaffEvalAppealDto>>(
        `${BASE}/appeals?${qs({ status, page: String(page), pageSize: String(pageSize) })}`
      ),
    placeholderData: keepPreviousData
  })
}
export const useCreateAppeal = () =>
  useWrite((i: StaffEvalAppealCreateInput) => send<StaffEvalAppealDto>('POST', '/appeals', i))
export const useResolveAppeal = () =>
  useWrite(({ id, ...body }: StaffEvalAppealResolveInput & { id: string }) =>
    send<StaffEvalAppealDto>('POST', `/appeals/${id}/resolve`, body)
  )
