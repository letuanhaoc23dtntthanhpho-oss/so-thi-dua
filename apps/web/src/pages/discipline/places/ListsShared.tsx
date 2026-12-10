import { App as AntdApp, Select } from 'antd'
import type { EvaluationImpactDto } from '@sotd/shared'
import { useClasses } from '../../../api/classes'
import { errorMessage } from '../../../lib/errors'

interface ClassRef {
  classId: string | null
  className: string | null
  classDeleted: boolean
}

export function classLabel(row: ClassRef): string {
  if (!row.classId) return ''
  return row.classDeleted ? `${row.className ?? ''} (đã xóa)` : (row.className ?? '')
}

/** Chọn lớp cho Form.Item (value/onChange) hoặc bộ lọc; `current` giữ lại lớp đã xóa đang gán. */
export function ClassField({
  value,
  onChange,
  current,
  placeholder = 'Không gán',
  label = 'Lớp'
}: {
  value?: string | null
  onChange?: (classId: string | null) => void
  current?: ClassRef
  placeholder?: string
  label?: string
}) {
  const { data: classes = [] } = useClasses()
  const options = classes.map((c) => ({ value: c.id, label: c.name }))
  if (current?.classId && current.classDeleted) {
    options.push({ value: current.classId, label: classLabel(current) })
  }
  return (
    <Select
      aria-label={label}
      allowClear
      showSearch
      optionFilterProp="label"
      placeholder={placeholder}
      value={value ?? undefined}
      options={options}
      onChange={(v: string | undefined) => onChange?.(v ?? null)}
    />
  )
}
/** Hỏi số lần chấm bị ảnh hưởng rồi mới xác nhận xóa; dòng này luôn hiện, kể cả khi n = 0. */
export function useConfirmDelete() {
  const { modal, message } = AntdApp.useApp()
  return async (
    name: string,
    impact: (() => Promise<EvaluationImpactDto>) | null,
    remove: () => Promise<unknown>
  ) => {
    try {
      const evaluations = impact ? (await impact()).evaluations : null
      modal.confirm({
        title: `Xóa "${name}"?`,
        content:
          evaluations === null
            ? 'Bạn có chắc chắn?'
            : `${evaluations} lần chấm điểm bị ảnh hưởng. Bạn có chắc chắn?`,
        okText: 'Xóa',
        okButtonProps: { danger: true },
        cancelText: 'Hủy',
        onOk: async () => {
          try {
            await remove()
          } catch (err) {
            void message.error(errorMessage(err))
          }
        }
      })
    } catch (err) {
      void message.error(errorMessage(err))
    }
  }
}
