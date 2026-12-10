import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImportPreviewDto } from '@sotd/shared'
import { apiUpload } from './client'

export const IMPORT_TEMPLATE_URL = '/api/v1/admin/import/template'

export const usePreviewImport = () =>
  useMutation({
    mutationFn: (file: File) => apiUpload<ImportPreviewDto>('/admin/import/preview', file)
  })

export function useCommitImport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { file: File; acknowledgeWarnings: boolean }) =>
      apiUpload<ImportPreviewDto>(
        `/admin/import/commit?acknowledgeWarnings=${v.acknowledgeWarnings}`,
        v.file
      ),
    onSuccess: async () => {
      await Promise.all(
        ['classes', 'rooms', 'areas', 'departments', 'teachers'].map((k) =>
          qc.invalidateQueries({ queryKey: [k] })
        )
      )
    }
  })
}
