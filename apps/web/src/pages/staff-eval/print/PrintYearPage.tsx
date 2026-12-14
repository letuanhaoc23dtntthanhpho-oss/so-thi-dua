import { useSearchParams } from 'react-router'
import { useQueries } from '@tanstack/react-query'
import { periodLabel, type StaffEvalYearDto } from '@sotd/shared'
import { yearQuery } from '../../../api/staff-eval-summary'
import { errorMessage } from '../../../lib/errors'
import { parseIds, PrintShell, useNameHints } from './PrintShell'
import { YearForm } from './YearForm'

/** "Tên (năm, Quý II)": người có kết quả đã chốt mà điểm đã đổi sau đó. */
export function outdatedNotes(dtos: readonly StaffEvalYearDto[]): string[] {
  return dtos.flatMap((d) => {
    const where = [
      ...(d.decision?.outdated ? [`năm ${d.year}`] : []),
      ...d.quarters.filter((q) => q.decision?.outdated).map((q) => periodLabel(q.period))
    ]
    return where.length > 0 ? [`${d.fullName} (${where.join(', ')})`] : []
  })
}

/** Mẫu 02: `/in/danh-gia/nam?nam=2026&nguoi=<userId>,…` (bỏ `nguoi`: của tôi). */
export function PrintYearPage() {
  const [params] = useSearchParams()
  const year = params.get('nam') ?? ''
  const validYear = /^\d{4}$/.test(year)
  const raw = params.get('nguoi')
  const { ids, over } = parseIds(raw)
  const who: (string | undefined)[] = ids.length > 0 ? ids : [undefined]
  const hints = useNameHints()
  const results = useQueries({
    queries: who.map((id) => ({
      ...yearQuery(year, id),
      enabled: validYear,
      refetchOnMount: 'always' as const,
      refetchOnWindowFocus: false,
      retry: 1
    }))
  })
  const loading = validYear && results.some((r) => r.isPending || r.isFetching)
  const ok = results.flatMap((r) => (r.isSuccess && r.fetchStatus === 'idle' ? [r.data] : []))
  const stale = outdatedNotes(ok)
  const errors = validYear
    ? results.flatMap((r, i) =>
        r.isError
          ? [
              `${who[i] ? (hints[who[i]!] ?? `Người mã ${who[i]!.slice(0, 8)}`) : 'Phiếu của bạn'}: ${errorMessage(r.error)}`
            ]
          : []
      )
    : ['Thiếu hoặc sai năm cần in.']
  // Mất mạng: TanStack tạm dừng tải và còn giữ bản cũ; không cho in bản cũ.
  if (results.some((r) => r.fetchStatus === 'paused'))
    errors.push('Đang mất mạng, chưa tải được phiếu mới nhất. Phiếu sẽ hiện khi có mạng lại.')
  if (over) errors.push('Chỉ in tối đa 60 phiếu một lần; các phiếu sau đó đã bị bỏ qua.')
  return (
    <PrintShell
      docTitle={`Phieu-xep-loai-${year}`}
      loading={loading}
      canPrint={!loading && ok.length > 0}
      errors={errors}
      toolbarExtra={
        stale.length > 0 ? (
          <span role="alert" className="pp-noprint">
            Dữ liệu tháng đã đổi sau khi chốt (không in ra giấy): {stale.join('; ')}.
          </span>
        ) : null
      }
    >
      {ok.map((dto) => (
        <YearForm key={dto.userId} dto={dto} />
      ))}
    </PrintShell>
  )
}
