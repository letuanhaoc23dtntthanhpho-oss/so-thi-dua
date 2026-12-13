import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImportCommitDto, ImportKind, ImportPreviewDto } from '@sotd/shared'
import { apiUpload } from './client'

export const importTemplateUrl = (kind: ImportKind) => `/api/v1/import/${kind}/template`

/** Query cần làm mới sau khi nhập từng loại (danh sách của màn + query phụ dùng ở select). */
const INVALIDATE: Record<ImportKind, readonly (readonly string[])[]> = {
  classes: [['classes'], ['class-teachers'], ['public', 'classes']],
  targets: [['scoring-config']],
  criteria: [['criteria'], ['scoring-config']],
  redFlags: [['staff']],
  disciplineTeachers: [['staff']],
  studentProfiles: [['student-profile'], ['classes', 'students']],
  staffMembers: [['staff-eval']]
}

/** Query gửi kèm (vd `categoryId` cho `targets`/`criteria`). */
export type ImportQuery = Record<string, string>
const extraQs = (query: ImportQuery | undefined) => {
  const s = new URLSearchParams(query).toString()
  return s ? `&${s}` : ''
}

export const usePreviewImport = (kind: ImportKind, query?: ImportQuery) =>
  useMutation({
    mutationFn: (file: File) =>
      apiUpload<ImportPreviewDto>(
        `/import/${kind}/preview${query ? `?${new URLSearchParams(query).toString()}` : ''}`,
        file
      )
  })

export function useCommitImport(
  kind: ImportKind,
  extra: readonly (readonly string[])[] = [],
  query?: ImportQuery
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { file: File; acknowledgeWarnings: boolean }) =>
      apiUpload<ImportCommitDto>(
        `/import/${kind}/commit?acknowledgeWarnings=${v.acknowledgeWarnings}${extraQs(query)}`,
        v.file
      ),
    onSuccess: async () => {
      await Promise.all(
        [...INVALIDATE[kind], ...extra].map((k) => qc.invalidateQueries({ queryKey: [...k] }))
      )
    }
  })
}
