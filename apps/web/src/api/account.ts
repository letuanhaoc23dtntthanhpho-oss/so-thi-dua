import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from './client'
import { ME_KEY, type MeResponse } from './auth'

export function useUpdatePreferences() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { autoScore: boolean }) =>
      apiFetch<MeResponse>('/account/preferences', { method: 'PATCH', body }),
    onSuccess: (me) => qc.setQueryData(ME_KEY, me)
  })
}

export function useDeleteAccount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { password: string }) =>
      apiFetch<void>('/account', { method: 'DELETE', body }),
    onSuccess: () => {
      qc.setQueryData(ME_KEY, null)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] })
    }
  })
}
