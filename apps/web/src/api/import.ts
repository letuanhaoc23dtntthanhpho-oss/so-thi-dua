import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImportCommitDto, ImportKind, ImportPreviewDto } from '@sotd/shared'
import { apiUpload } from './client'

export const importTemplateUrl = (kind: ImportKind) => `/api/v1/import/${kind}/template`

/** Query cần làm mới sau khi nhập từng loại (danh sách của màn + query phụ dùng ở select). */
const INVALIDATE: Record<ImportKind, readonly (readonly string[])[]> = {
  classes: [['classes'], ['class-teachers'], ['public', 'classes']],
  departments: [['departments'], ['teachers'], ['staff', 'department-options']],
  members: [['departments'], ['teachers']],
  rooms: [['rooms']],
  areas: [['areas']],
  criteria: [['criteria']],
  redFlags: [['staff']],
  disciplineTeachers: [['staff']]
}

export const usePreviewImport = (kind: ImportKind) =>
  useMutation({
    mutationFn: (file: File) => apiUpload<ImportPreviewDto>(`/import/${kind}/preview`, file)
  })

export function useCommitImport(kind: ImportKind, extra: readonly (readonly string[])[] = []) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { file: File; acknowledgeWarnings: boolean }) =>
      apiUpload<ImportCommitDto>(
        `/import/${kind}/commit?acknowledgeWarnings=${v.acknowledgeWarnings}`,
        v.file
      ),
    onSuccess: async () => {
      await Promise.all(
        [...INVALIDATE[kind], ...extra].map((k) => qc.invalidateQueries({ queryKey: [...k] }))
      )
    }
  })
}
