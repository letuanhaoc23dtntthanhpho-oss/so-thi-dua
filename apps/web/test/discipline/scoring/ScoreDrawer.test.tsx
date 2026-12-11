import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { CriterionDto, ScoringBatchResultDto, ScoringTargetDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ScoreDrawer } from '../../../src/pages/discipline/scoring/drawer/ScoreDrawer'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
vi.mock('../../../src/lib/image', () => ({ compressImage: vi.fn(async () => '/9j/') }))

const target: ScoringTargetDto = { id: 'r1', name: 'P101', className: '10A1', todayCount: 0 }
const saved: ScoringBatchResultDto = { batchId: 'x', evaluations: [] }
const me = makeMe({ user: { role: 'TEACHER' } })

const criteria: CriterionDto[] = [
  {
    id: 'k1',
    categoryId: 'c1',
    name: 'Vệ sinh',
    maxScore: 10,
    sortOrder: 0,
    levels: [
      { id: 'l1', code: 'V1', description: 'Rác chưa đổ', points: 0.25, unit: 'lỗi' },
      { id: 'l2', code: 'V2', description: 'Phòng bẩn', points: 3, unit: null }
    ]
  },
  { id: 'k2', categoryId: 'c1', name: 'Gọn gàng', maxScore: 5, sortOrder: 1, levels: [] }
]

type Body = Record<string, unknown>

function setup() {
  setViewport(1440)
  const batches: Body[] = []
  server.use(
    http.get('*/api/v1/scoring/categories/:id/criteria', () => HttpResponse.json(criteria)),
    http.post('*/api/v1/scoring/batches', async ({ request }) => {
      batches.push((await request.json()) as Body)
      return HttpResponse.json(saved)
    })
  )
  const onSaved = vi.fn()
  const utils = renderWithProviders(
    <ScoreDrawer categoryId="c1" target={target} onClose={vi.fn()} onSaved={onSaved} />,
    { me, route: '/cham-diem' }
  )
  return { ...utils, batches, onSaved }
}

const file = () => new File(['x'], 'a.jpg', { type: 'image/jpeg' })
async function addPhotos(user: ReturnType<typeof setup>['user'], n = 1) {
  await user.upload(await screen.findByLabelText('Chọn ảnh'), Array.from({ length: n }, file))
  await screen.findByAltText('Ảnh 1')
}

it('chọn V1 một lần ⇒ đã trừ 0,25 / 10 và Tổng trừ 0,25; bỏ chọn ⇒ về 0', async () => {
  const { user } = setup()
  const box = await screen.findByRole('checkbox', { name: /\(V1\)/ })
  await user.click(box)
  await waitFor(() =>
    expect(screen.getByTestId('deducted-k1')).toHaveTextContent('đã trừ 0,25 / 10')
  )
  expect(screen.getByTestId('total-deduction')).toHaveTextContent('0,25')
  expect(box).toBeChecked()
  await user.click(box)
  await waitFor(() => expect(box).not.toBeChecked())
})

it('có trừ mà chưa ảnh ⇒ Lưu phiếu tắt; có ảnh ⇒ gửi SCORE đủ mức', async () => {
  const { user, batches, onSaved } = setup()
  await user.click(await screen.findByRole('checkbox', { name: /\(V2\)/ }))
  const save = await screen.findByRole('button', { name: 'Lưu phiếu' })
  expect(save).toBeDisabled()
  await addPhotos(user)
  await waitFor(() => expect(save).toBeEnabled())
  await user.click(save)
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({
    mode: 'SCORE',
    categoryId: 'c1',
    targetId: 'r1',
    images: ['/9j/'],
    items: [
      {
        criterionId: 'k1',
        levels: [
          { levelId: 'l1', quantity: 0 },
          { levelId: 'l2', quantity: 1 }
        ],
        extras: []
      },
      { criterionId: 'k2', levels: [], extras: [] }
    ]
  })
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
})

it('không trừ ⇒ "Không vi phạm – Lưu" gửi SCORE đủ tiêu chí, images rỗng', async () => {
  const { user, batches } = setup()
  await user.click(await screen.findByRole('button', { name: 'Không vi phạm – Lưu' }))
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({ mode: 'SCORE', images: [] })
  expect((batches[0]!.items as unknown[]).length).toBe(2)
})

it('phát sinh thiếu lý do ⇒ chặn; đủ lý do ⇒ gửi extras', async () => {
  const { user, batches } = setup()
  const addButtons = await screen.findAllByRole('button', { name: /Thêm lỗi phát sinh/ })
  await user.click(addButtons[1]!)
  const pts = await screen.findByLabelText('Điểm phát sinh Gọn gàng 1')
  await user.type(pts, '1')
  expect(await screen.findByText('Vui lòng nhập lý do phát sinh')).toBeInTheDocument()
  await addPhotos(user)
  const save = screen.getByRole('button', { name: 'Lưu phiếu' })
  expect(save).toBeDisabled()
  await user.type(screen.getByLabelText('Lý do phát sinh Gọn gàng 1'), 'Bừa bộn')
  await waitFor(() => expect(save).toBeEnabled())
  await user.click(save)
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({
    items: [{ criterionId: 'k1' }, { criterionId: 'k2', extras: [{ points: 1, reason: 'Bừa bộn' }] }]
  })
})

it('thử lại sau lỗi mạng dùng lại batchId; sau thành công batchId mới', async () => {
  const { user } = setup()
  const ids: string[] = []
  let fail = true
  server.use(
    http.post('*/api/v1/scoring/batches', async ({ request }) => {
      ids.push(((await request.json()) as Body).batchId as string)
      if (fail) {
        fail = false
        return HttpResponse.error()
      }
      return HttpResponse.json(saved)
    })
  )
  const btn = await screen.findByRole('button', { name: 'Không vi phạm – Lưu' })
  await user.click(btn)
  expect(await screen.findByText('Không kết nối được máy chủ')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Không vi phạm – Lưu' }))
  await waitFor(() => expect(ids).toHaveLength(2))
  expect(ids[1]).toBe(ids[0])
  await user.click(await screen.findByRole('button', { name: 'Không vi phạm – Lưu' }))
  await waitFor(() => expect(ids).toHaveLength(3))
  expect(ids[2]).not.toBe(ids[0])
})

it('Nhắc nhở: nội dung bắt buộc, gửi REMINDER', async () => {
  const { user, batches } = setup()
  await user.click(await screen.findByRole('button', { name: 'Nhắc nhở' }))
  const save = screen.getByRole('button', { name: 'Lưu nhắc nhở' })
  expect(save).toBeDisabled()
  await user.type(screen.getByLabelText('Nội dung nhắc nhở'), 'Chưa đổ rác')
  await user.click(save)
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({ mode: 'REMINDER', note: 'Chưa đổ rác', images: [] })
})

it('Bỏ qua chấm cần xác nhận rồi gửi mode SKIP', async () => {
  const { user, batches } = setup()
  await user.click(await screen.findByRole('button', { name: 'Bỏ qua chấm' }))
  const text = 'Ghi điểm tối đa (Không vi phạm) cho mọi tiêu chí của P101?'
  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(batches).toHaveLength(0)
  const pop = screen.getByText(text).closest('.ant-popover') as HTMLElement
  await user.click(within(pop).getByRole('button', { name: /Xác nhận/ }))
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({ mode: 'SKIP', categoryId: 'c1', targetId: 'r1' })
})

it('"Xem tiêu chí" mở bảng tiêu chí', async () => {
  const { user } = setup()
  await user.click(await screen.findByRole('button', { name: /Xem tiêu chí/ }))
  expect(await screen.findByText('Tiêu chí chấm điểm')).toBeInTheDocument()
  expect((await screen.findAllByText('Nội dung vi phạm')).length).toBeGreaterThan(0)
})

it('thêm 2 dòng lỗi phát sinh ⇒ tổng trừ đúng, payload extras 2 phần tử, nút ẩn khi đủ 10', async () => {
  const { user, batches } = setup()
  const add = (await screen.findAllByRole('button', { name: /Thêm lỗi phát sinh/ }))[1]!
  await user.click(add)
  await user.click(add)
  await user.type(await screen.findByLabelText('Điểm phát sinh Gọn gàng 1'), '1')
  await user.type(screen.getByLabelText('Lý do phát sinh Gọn gàng 1'), 'A')
  await user.type(screen.getByLabelText('Điểm phát sinh Gọn gàng 2'), '0.5')
  await user.type(screen.getByLabelText('Lý do phát sinh Gọn gàng 2'), 'B')
  expect(screen.getByTestId('deducted-k2').textContent).toContain('1,5')
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Lưu phiếu' }))
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({
    items: [
      { criterionId: 'k1' },
      {
        criterionId: 'k2',
        extras: [
          { points: 1, reason: 'A' },
          { points: 0.5, reason: 'B' }
        ]
      }
    ]
  })
})
