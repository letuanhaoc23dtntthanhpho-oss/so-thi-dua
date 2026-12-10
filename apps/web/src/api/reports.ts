import { useQuery } from '@tanstack/react-query'
import type { ReportWeeksDto, WeeklyRankingDto } from '@sotd/shared'
import { apiFetch } from './client'

export const REPORTS_KEY = ['reports'] as const

export function useReportWeeks() {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'weeks'],
    queryFn: () => apiFetch<ReportWeeksDto>('/reports/weeks')
  })
}

export function useWeeklyRanking(weekStart: string | null) {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'weekly', weekStart],
    queryFn: () => apiFetch<WeeklyRankingDto>(`/reports/weekly?weekStart=${weekStart}`),
    enabled: weekStart !== null
  })
}
