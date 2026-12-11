import { useEffect, useState, type ReactNode } from 'react'
import { Button, Card, Form, Grid } from 'antd'
import { DownOutlined, UpOutlined } from '@ant-design/icons'
import type { GuideTargetId } from '@sotd/shared'
import type { FilterValues } from './useTableState'

export interface SearchPanelProps<F extends FilterValues> {
  initialValues: F
  /** Giá trị mặc định của bộ lọc (khác rỗng) — dùng khi Nhập lại để ô khớp bộ lọc được áp dụng. */
  defaultValues?: F
  onSearch(values: F): void
  onReset(): void
  /** Các `<Form.Item name=…>`. */
  children: ReactNode
  title?: string
  /** Điểm neo cho trợ lý robot (`data-guide`). */
  guide?: GuideTargetId
}

function toText(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (
    typeof v === 'object' &&
    'format' in v &&
    typeof (v as { format: unknown }).format === 'function'
  ) {
    return (v as { format: (f: string) => string }).format('YYYY-MM-DD')
  }
  return String(v)
}

/** Khung "Điều kiện tìm kiếm": bộ lọc chỉ áp dụng khi bấm Tìm kiếm / Enter. */
export function SearchPanel<F extends FilterValues>({
  initialValues,
  defaultValues,
  onSearch,
  onReset,
  children,
  title = 'Điều kiện tìm kiếm',
  guide
}: SearchPanelProps<F>) {
  const screens = Grid.useBreakpoint()
  const [form] = Form.useForm()
  const [userCollapsed, setUserCollapsed] = useState<boolean | undefined>(undefined)
  const collapsed = userCollapsed ?? !screens.md
  const columns = screens.lg ? 3 : screens.md ? 2 : 1

  const initialKey = JSON.stringify(initialValues)
  useEffect(() => {
    form.setFieldsValue(initialValues)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKey])

  const submit = (values: Record<string, unknown>) => {
    const out: FilterValues = {}
    for (const key of Object.keys(initialValues)) out[key] = toText(values[key])
    onSearch(out as F)
  }

  const reset = () => {
    const cleared: Record<string, undefined> = {}
    for (const key of Object.keys(initialValues)) cleared[key] = undefined
    form.setFieldsValue({ ...cleared, ...defaultValues })
    onReset()
  }

  return (
    <Card
      size="small"
      title={title}
      data-guide={guide}
      extra={
        <Button
          type="text"
          size="small"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Mở rộng điều kiện tìm kiếm' : 'Thu gọn điều kiện tìm kiếm'}
          icon={collapsed ? <DownOutlined /> : <UpOutlined />}
          onClick={() => setUserCollapsed(!collapsed)}
        />
      }
      style={{ marginBottom: 12 }}
      styles={collapsed ? { body: { display: 'none' } } : undefined}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialValues}
        onFinish={submit}
        style={{ display: collapsed ? 'none' : undefined }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            columnGap: 16
          }}
        >
          {children}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
          <Button onClick={reset}>Nhập lại</Button>
          <Button type="primary" htmlType="submit">
            Tìm kiếm
          </Button>
        </div>
      </Form>
    </Card>
  )
}
