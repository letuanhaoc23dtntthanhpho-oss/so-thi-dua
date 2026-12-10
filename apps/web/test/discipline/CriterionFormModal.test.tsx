import { screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { CriterionDto } from '@sotd/shared'
import { CriterionFormModal } from '../../src/pages/discipline/content/CriterionFormModal'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const L1 = '11111111-1111-4111-8111-111111111111'
const L2 = '22222222-2222-4222-8222-222222222222'

const criterion: CriterionDto = {
  id: '33333333-3333-4333-8333-333333333333',
  categoryId: '44444444-4444-4444-8444-444444444444',
  name: 'Vệ sinh',
  maxScore: 5,
  sortOrder: 0,
  levels: [
    { id: L1, code: 'V1', description: 'Rác', points: 1, unit: null },
    { id: L2, code: null, description: 'Bẩn', points: 2, unit: 'lần' }
  ] as CriterionDto['levels']
}

it('sửa tiêu chí: gửi id mức cũ, mức thêm mới không có id', async () => {
  setViewport(1280)
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  const { user } = renderWithProviders(
    <CriterionFormModal open criterion={criterion} onCancel={() => undefined} onSubmit={onSubmit} />
  )
  await user.click(screen.getByRole('button', { name: /Thêm mức trừ/ }))
  await user.type(screen.getByLabelText('Nội dung vi phạm 3'), 'Mới')
  await user.type(screen.getByLabelText('Điểm trừ 3'), '0.5')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(onSubmit).toHaveBeenCalled())
  const levels = onSubmit.mock.calls[0]![0].levels as { id?: string }[]
  expect(levels.map((l) => l.id)).toEqual([L1, L2, undefined])
  expect('id' in levels[2]!).toBe(false)
})
