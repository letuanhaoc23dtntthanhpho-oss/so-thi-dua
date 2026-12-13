import { useEffect, useRef, useState } from 'react'
import { Input, Typography } from 'antd'
import { formatQty, parseQty } from './numbers'

/**
 * Ô nhập số lượng kiểu Việt: dấu phẩy thập phân, tối đa 2 chữ số, "1.234" là 1234. Lỗi báo ngay
 * tại ô; `onChange(value, bad)` với `bad` = chữ đang nhập chưa hợp lệ (giá trị khi đó là null).
 */
export function QtyInput({
  value,
  onChange,
  label,
  id,
  suffix,
  width = 96,
  placeholder,
  disabled,
  invalid,
  small
}: {
  value: number | null
  onChange(value: number | null, bad: boolean): void
  label: string
  id?: string
  suffix?: string
  width?: number
  placeholder?: string
  disabled?: boolean
  /** Lỗi do nơi dùng (vd. phải lớn hơn 0). */
  invalid?: boolean
  small?: boolean
}) {
  const [text, setText] = useState(formatQty(value))
  const [error, setError] = useState<string | null>(null)
  const own = useRef<number | null>(value)
  // Khi chữ đang sai, nơi dùng quy giá trị về 0/null: nhớ giá trị đó để không xóa chữ đang nhập.
  const invalidMapped = useRef<{ v: number | null } | 'pending' | null>(null)
  // Giá trị đổi từ bên ngoài (ghép bản mới, hoàn tác): đồng bộ lại chữ.
  useEffect(() => {
    if (invalidMapped.current === 'pending') {
      invalidMapped.current = { v: value }
      return
    }
    if (invalidMapped.current && invalidMapped.current.v === value) return
    if (value !== own.current || invalidMapped.current) {
      invalidMapped.current = null
      own.current = value
      setText(formatQty(value))
      setError(null)
    }
  }, [value])
  return (
    <span style={{ display: 'inline-block' }}>
      <Input
        id={id}
        size={small ? 'small' : undefined}
        inputMode="decimal"
        aria-label={label}
        aria-invalid={error !== null || invalid ? true : undefined}
        status={error !== null || invalid ? 'error' : undefined}
        style={{ width }}
        placeholder={placeholder}
        disabled={disabled}
        suffix={suffix}
        value={text}
        onChange={(e) => {
          const t = e.target.value
          setText(t)
          const r = parseQty(t)
          if (r.ok) {
            setError(null)
            invalidMapped.current = null
            own.current = r.value
            onChange(r.value, false)
          } else {
            setError(r.error)
            invalidMapped.current = 'pending'
            own.current = null
            onChange(null, true)
          }
        }}
        onBlur={() => {
          const r = parseQty(text)
          if (r.ok) setText(formatQty(r.value))
        }}
      />
      {error && (
        <div>
          <Typography.Text type="danger" role="alert" style={{ fontSize: 12 }}>
            {error}
          </Typography.Text>
        </div>
      )}
    </span>
  )
}
