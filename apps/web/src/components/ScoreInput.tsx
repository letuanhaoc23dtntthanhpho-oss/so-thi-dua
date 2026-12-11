import { InputNumber, type InputNumberProps } from 'antd'

/** Nhận cả "," và "." làm dấu thập phân; hiển thị bằng ",". */
export function parseScoreInput(text: string | undefined): number {
  const s = (text ?? '').replace(/,/g, '.').replace(/[^\d.-]/g, '')
  return s as unknown as number
}

export function formatScoreInput(
  value: string | number | undefined,
  info: { userTyping: boolean; input: string }
): string {
  if (info.userTyping) return info.input
  return value === undefined || value === null ? '' : String(value).replace('.', ',')
}

export type ScoreInputProps = Omit<InputNumberProps<number>, 'parser' | 'formatter'>

/** Ô nhập điểm dùng chung: gõ "7,5" hoặc "7.5" đều ra 7.5. */
export function ScoreInput(props: ScoreInputProps) {
  return (
    <InputNumber<number>
      inputMode="decimal"
      {...props}
      decimalSeparator=","
      parser={parseScoreInput}
      formatter={formatScoreInput}
    />
  )
}
