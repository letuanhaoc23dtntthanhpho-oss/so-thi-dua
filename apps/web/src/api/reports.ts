import { useQuery } from '@tanstack/react-query'
import type { ReportWeeksDto, WeeklyReportDto } from '@sotd/shared'
import { apiFetch } from './client'

export const REPORTS_KEY = ['reports'] as const

export function useReportWeeks() {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'weeks'],
    queryFn: () => apiFetch<ReportWeeksDto>('/reports/weeks')
  })
}

export function useWeeklyReport(weekStart: string | null) {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'weekly', weekStart],
    queryFn: () => apiFetch<WeeklyReportDto>(`/reports/weekly?weekStart=${weekStart}`),
    enabled: weekStart !== null
  })
}
