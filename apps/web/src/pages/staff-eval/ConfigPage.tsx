import { useState } from 'react'
import { Segmented, Space } from 'antd'
import { ConfigDepartments } from './ConfigDepartments'
import { ConfigMembers } from './ConfigMembers'
import { ConfigPositions } from './ConfigPositions'
import { ConfigSetting } from './ConfigSetting'

const SECTIONS = [
  { key: 'nhan-su', label: 'Nhân sự', Panel: ConfigMembers },
  { key: 'to', label: 'Tổ', Panel: ConfigDepartments },
  { key: 'vi-tri', label: 'Vị trí và danh mục việc', Panel: ConfigPositions },
  { key: 'han-nop', label: 'Hạn nộp', Panel: ConfigSetting }
] as const

/** "Cấu hình": nhân sự, tổ, vị trí và danh mục việc, hạn nộp. */
export function ConfigPage() {
  const [key, setKey] = useState<(typeof SECTIONS)[number]['key']>('nhan-su')
  const current = SECTIONS.find((s) => s.key === key) ?? SECTIONS[0]
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Segmented
        aria-label="Mục cấu hình"
        value={key}
        onChange={(v) => setKey(v as typeof key)}
        options={SECTIONS.map((s) => ({ value: s.key, label: s.label }))}
      />
      <current.Panel />
    </Space>
  )
}
