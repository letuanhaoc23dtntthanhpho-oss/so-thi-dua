import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Checkbox } from 'antd'
import { useQueries } from '@tanstack/react-query'
import type { StaffEvaluationDto } from '@sotd/shared'
import { apiFetch } from '../../../api/client'
import { STAFF_EVAL_KEY } from '../../../api/staff-eval'
import { errorMessage } from '../../../lib/errors'
import { MonthForm } from './MonthForm'
import { parseIds, PrintShell, useNameHints } from './PrintShell'

/** Mẫu 01: `/in/danh-gia/thang?ids=a,b` (tối đa 60 phiếu, mỗi phiếu một trang). */
export function PrintMonthPage() {
  const [params] = useSearchParams()
  const { ids, over } = parseIds(params.get('ids'))
  const hints = useNameHints()
  const [withTasks, setWithTasks] = useState(false)
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: [...STAFF_EVAL_KEY, 'evaluation', id],
      queryFn: () => apiFetch<StaffEvaluationDto>(`/staff-eval/evaluations/${id}`),
      // Luôn tải lại khi mở trang in; phiếu lỗi không được dùng lại bản cũ trong bộ nhớ đệm.
      refetchOnMount: 'always' as const,
      refetchOnWindowFocus: false,
      retry: 1
    }))
  })
  const loading = results.some((r) => r.isPending || r.isFetching)
  const ok = results.flatMap((r) => (r.isSuccess && r.fetchStatus === 'idle' ? [r.data] : []))
  const errors = results.flatMap((r, i) =>
    r.isError
      ? [`${hints[ids[i]!] ?? `Phiếu mã ${ids[i]!.slice(0, 8)}`}: ${errorMessage(r.error)}`]
      : []
  )
  // Mất mạng: TanStack tạm dừng tải và còn giữ bản cũ; không cho in bản cũ.
  if (results.some((r) => r.fetchStatus === 'paused'))
    errors.push('Đang mất mạng, chưa tải được phiếu mới nhất. Phiếu sẽ hiện khi có mạng lại.')
  if (over) errors.push('Chỉ in tối đa 60 phiếu một lần; các phiếu sau đó đã bị bỏ qua.')
  const month = ok[0]?.month ?? ''
  return (
    <PrintShell
      docTitle={`Phieu-danh-gia-${month || 'thang'}`}
      loading={loading}
      canPrint={!loading && ok.length > 0}
      errors={ids.length === 0 ? ['Chưa chọn phiếu nào để in.'] : errors}
      toolbarExtra={
        <Checkbox checked={withTasks} onChange={(e) => setWithTasks(e.target.checked)}>
          Kèm bảng kê công việc
        </Checkbox>
      }
    >
      {ok.map((ev) => (
        <MonthForm key={ev.id} ev={ev} withTasks={withTasks} />
      ))}
    </PrintShell>
  )
}
