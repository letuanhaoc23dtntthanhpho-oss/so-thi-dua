import { useEffect, useState } from 'react'
import { Select } from 'antd'
import type { Role } from '@sotd/shared'
import { useStaffMembers } from '../../api/staff-eval'

/** Chọn một người (tìm theo tên/email) trong số nhân sự đang hoạt động; `roles` giới hạn vai trò. */
export function PersonSelect({
  value,
  onChange,
  roles,
  excludeRoles,
  label,
  initialName
}: {
  value?: string | null
  onChange?(v: string | null): void
  roles?: readonly Role[]
  /** Vai trò không được chọn (vd. Quản trị viên không làm trưởng tổ). */
  excludeRoles?: readonly Role[]
  label: string
  initialName?: string | null
}) {
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300)
    return () => clearTimeout(t)
  }, [input])
  const res = useStaffMembers({ page: '1', pageSize: '20', ...(q ? { q } : {}) })
  const found = (res.data?.items ?? []).filter(
    (m) => (!roles || roles.includes(m.role)) && !excludeRoles?.includes(m.role)
  )
  const options = found.map((m) => ({ value: m.userId, label: m.fullName }))
  if (value && initialName && !options.some((o) => o.value === value))
    options.unshift({ value, label: initialName })
  return (
    <Select
      showSearch
      allowClear
      aria-label={label}
      placeholder="Gõ tên hoặc email"
      filterOption={false}
      searchValue={input}
      onSearch={setInput}
      value={value ?? undefined}
      onChange={(v) => onChange?.(v ?? null)}
      loading={res.isFetching}
      options={options}
      notFoundContent={q ? 'Không tìm thấy' : null}
    />
  )
}
