import { render } from '@testing-library/react'
import { Card, Checkbox, Input, InputNumber, List, Radio, Segmented, Select, Tabs } from 'antd'
import { describe, expect, it } from 'vitest'
import { findTarget, highlightBox } from '../../src/assistant/find-target'

describe('data-guide đi xuống DOM qua các thành phần antd', () => {
  it('Input, Input.Password, Input.Search, InputNumber, Select, Checkbox, Card, Tabs', () => {
    render(
      <div>
        <Input data-guide="account.fullname" />
        <Input.Password data-guide="account.password" />
        <Input.Search data-guide="scoring.search" />
        <InputNumber addonBefore="Điểm mới" data-guide="appeals.new-score" />
        <Select data-guide="summary.week" options={[{ value: 'a', label: 'A' }]} />
        <Checkbox data-guide="scoring.level">Mức trừ 1</Checkbox>
        <Card data-guide="appeals.filter">x</Card>
        <List
          dataSource={['p101']}
          renderItem={(t) => <List.Item data-guide="scoring.target">{t}</List.Item>}
        />
        <Tabs
          items={[{ key: 'a', label: <span data-guide="summary.detail-tab">Chi tiết</span> }]}
        />
      </div>
    )
    for (const id of [
      'account.fullname',
      'account.password',
      'scoring.search',
      'appeals.new-score',
      'summary.week',
      'scoring.level',
      'appeals.filter',
      'scoring.target',
      'summary.detail-tab'
    ] as const) {
      expect(findTarget(id), id).not.toBeNull()
    }
  })

  it('highlightBox lấy phần bọc ngoài của ô nhập/ô chọn/hộp tick/tab', () => {
    render(
      <div>
        <Input.Password data-guide="account.password" />
        <Checkbox data-guide="scoring.level">Mức trừ 1</Checkbox>
        <Tabs
          items={[{ key: 'a', label: <span data-guide="summary.detail-tab">Chi tiết</span> }]}
        />
        <Select data-guide="summary.week" options={[]} />
      </div>
    )
    expect(highlightBox(findTarget('account.password')!).className).toContain(
      'ant-input-affix-wrapper'
    )
    expect(highlightBox(findTarget('scoring.level')!).className).toContain('ant-checkbox-wrapper')
    expect(highlightBox(findTarget('summary.detail-tab')!).className).toContain('ant-tabs-tab')
    expect(highlightBox(findTarget('summary.week')!).className).toContain('ant-select')
  })

  it('chọn theo chữ cho ô tick (chữ nằm trong nhãn bọc ngoài)', () => {
    render(
      <div>
        <Checkbox data-guide="scoring.level">Vứt rác bừa bãi</Checkbox>
        <Checkbox data-guide="scoring.level">Không gấp chăn</Checkbox>
      </div>
    )
    const el = findTarget('scoring.level', 'gấp chăn')!
    expect(highlightBox(el).textContent).toContain('Không gấp chăn')
  })

  it('Segmented bọc div vẫn tìm được', () => {
    render(
      <div data-guide="scoring.category">
        <Segmented options={['Nội vụ', 'Vệ sinh']} />
      </div>
    )
    expect(findTarget('scoring.category')).not.toBeNull()
  })
})

describe('điểm neo trang Đăng ký (2 bước)', () => {
  it('Radio.Group mang data-guide xuống DOM', () => {
    render(<Radio.Group data-guide="register.role" options={[{ value: 'a', label: 'A' }]} />)
    expect(findTarget('register.role')).not.toBeNull()
  })
})
