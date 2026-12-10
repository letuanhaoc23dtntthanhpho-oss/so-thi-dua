import { screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { WeekPicker } from '../../src/components/WeekPicker'
import { renderWithProviders } from '../utils/render'

it('hiện tuần và chuyển tuần ±7 ngày', async () => {
  const onChange = vi.fn()
  const { user } = renderWithProviders(<WeekPicker value="2026-12-07" onChange={onChange} />)
  expect(screen.getByText('Tuần từ 07/12/2026')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Tuần trước' }))
  expect(onChange).toHaveBeenLastCalledWith('2026-11-30')
  await user.click(screen.getByRole('button', { name: 'Tuần sau' }))
  expect(onChange).toHaveBeenLastCalledWith('2026-12-14')
})
