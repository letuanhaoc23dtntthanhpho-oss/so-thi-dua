import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConfigProvider } from 'antd'
import { beforeEach, expect, it, vi } from 'vitest'
import { CriteriaForm } from '../../src/pages/staff-eval/CriteriaForm'
import { setViewport } from '../utils/viewport'

const v = (level: number, score: number) => ({ level, score })

beforeEach(() => setViewport(1440))
const renderForm = (p: Parameters<typeof CriteriaForm>[0]) =>
  render(
    <ConfigProvider>
      <CriteriaForm {...p} />
    </ConfigProvider>
  )

it('chỉ đọc: không có radio, mỗi tiêu chí một dòng mức hiệu lực, hiện từng chặng khi khác nhau', () => {
  renderForm({
    readOnly: true,
    values: { 'I.1': v(4, 2), 'I.2': v(1, 5) },
    stages: [
      { label: 'Tự chấm', values: { 'I.1': v(1, 5), 'I.2': v(1, 5) } },
      { label: 'Tổ', values: { 'I.1': v(4, 2), 'I.2': v(1, 5) } },
      { label: 'Hiệu trưởng', values: { 'I.1': v(4, 2), 'I.2': v(1, 5) } }
    ]
  })
  expect(screen.queryAllByRole('radio')).toHaveLength(0)
  const i1 = within(screen.getByTestId('criterion-I.1'))
  expect(i1.getByText('Mức 4 (2 điểm)')).toBeInTheDocument()
  expect(
    i1.getByText(/Tự chấm: Mức 1 \(5 điểm\) · Tổ: Mức 4 \(2 điểm\) · Hiệu trưởng: Mức 4 \(2 điểm\)/)
  ).toBeInTheDocument()
  // các chặng giống nhau thì không nhắc lại
  expect(within(screen.getByTestId('criterion-I.2')).queryByText(/Tự chấm:/)).toBeNull()
})

it('chỉ đọc nhưng chưa có điểm: liệt kê chữ các mức, không có radio', () => {
  renderForm({ readOnly: true, values: {} })
  expect(screen.queryAllByRole('radio')).toHaveLength(0)
  expect(
    within(screen.getByTestId('criterion-I.1')).getAllByText(/Mức \d/).length
  ).toBeGreaterThanOrEqual(5)
})

it('điện thoại: tiêu chí đã chọn thu lại + nút Đổi; chưa chọn mở đủ 5 mức', async () => {
  setViewport(375)
  const onChange = vi.fn()
  renderForm({ values: { 'I.1': v(2, 4) }, onChange })
  const chosen = within(screen.getByTestId('criterion-I.1'))
  expect(chosen.queryAllByRole('radio')).toHaveLength(0)
  expect(chosen.getByText('Mức 2 (4 điểm)')).toBeInTheDocument()
  expect(within(screen.getByTestId('criterion-I.2')).getAllByRole('radio')).toHaveLength(5)
  const user = userEvent.setup()
  await user.click(chosen.getByRole('button', { name: 'Đổi mức tiêu chí I.1' }))
  expect(chosen.getAllByRole('radio')).toHaveLength(5)
  await user.click(chosen.getAllByRole('radio')[0]!)
  expect(onChange).toHaveBeenCalledWith('I.1', v(1, 5))
})
