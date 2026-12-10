import { http, HttpResponse } from 'msw'
import { screen, waitFor, within } from '@testing-library/react'
import type { ScoringBatchResultDto, ScoringTargetDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ScoreDrawer } from '../../../src/pages/discipline/scoring/drawer/ScoreDrawer'
import { server } from '../../msw'
import { makeMe } from '../../fixtures/me'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
vi.mock('../../../src/lib/image', () => ({ compressImage: vi.fn(async () => '/9j/') }))

const target: ScoringTargetDto = { id: 'r1', name: 'P101', className: '10A1', todayCount: 0 }
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const saved: ScoringBatchResultDto = { batchId: 'x', evaluations: [] }

const ai = makeMe({ user: { role: 'TEACHER', autoScore: true } })
const manual = makeMe({ user: { role: 'TEACHER', autoScore: false } })

type Body = Record<string, unknown>

function setup(me = ai) {
  setViewport(1440)
  const batches: Body[] = []
  const analyses: Body[] = []
  server.use(
    http.get('*/api/v1/criteria', () =>
      HttpResponse.json([
        { id: A, tab: 'DORM', name: 'Vệ sinh', maxScore: 5 },
        { id: B, tab: 'DORM', name: 'Nề nếp', maxScore: 10 }
      ])
    ),
    http.post('*/api/v1/scoring/ai-analyze', async ({ request }) => {
      analyses.push((await request.json()) as Body)
      return HttpResponse.json({
        items: [
          { criterionId: A, name: 'Vệ sinh', maxScore: 5, score: 4, note: 'Hơi bẩn' },
          { criterionId: B, name: 'Nề nếp', maxScore: 10, score: 10, note: 'Không vi phạm' }
        ]
      })
    }),
    http.post('*/api/v1/scoring/batches', async ({ request }) => {
      batches.push((await request.json()) as Body)
      return HttpResponse.json(saved)
    })
  )
  const onSaved = vi.fn()
  const utils = renderWithProviders(
    <ScoreDrawer tab="DORM" target={target} onClose={vi.fn()} onSaved={onSaved} />,
    { me, route: '/cham-diem' }
  )
  return { ...utils, batches, analyses, onSaved }
}

const file = () => new File(['x'], 'a.jpg', { type: 'image/jpeg' })

async function addPhotos(user: ReturnType<typeof setup>['user'], n = 1) {
  await user.upload(await screen.findByLabelText('Chọn ảnh'), Array.from({ length: n }, file))
  await screen.findByAltText('Ảnh 1')
}

it('AI: Phân tích mờ khi chưa có ảnh, gửi đúng body, hiện nhãn gợi ý', async () => {
  const { user, analyses } = setup()
  const btn = await screen.findByRole('button', { name: 'Phân tích' })
  expect(btn).toBeDisabled()
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Phân tích' }))
  expect(await screen.findByText('Gợi ý của AI — kiểm tra trước khi lưu')).toBeInTheDocument()
  expect(analyses).toEqual([{ tab: 'DORM', targetId: 'r1', images: ['/9j/'] }])
})

it('AI: điểm lẻ bị chặn, điểm đúng gửi mode AI', async () => {
  const { user, batches, onSaved } = setup()
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Phân tích' }))
  const score = await screen.findByLabelText('Điểm Vệ sinh')
  await user.clear(score)
  await user.type(score, '2.3')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Điểm phải là bội số của 0.5, từ 0 đến 5')).toBeInTheDocument()
  expect(batches).toHaveLength(0)
  await user.clear(score)
  await user.type(score, '3.5')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({
    mode: 'AI',
    tab: 'DORM',
    targetId: 'r1',
    images: ['/9j/'],
    items: [
      { criterionId: A, score: 3.5, note: 'Hơi bẩn' },
      { criterionId: B, score: 10, note: 'Không vi phạm' }
    ]
  })
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
})

it('thử lại sau lỗi mạng dùng lại batchId; sau thành công batchId mới', async () => {
  const { user, batches } = setup()
  const ids: string[] = []
  let fail = true
  server.use(
    http.post('*/api/v1/scoring/batches', async ({ request }) => {
      const b = (await request.json()) as Body
      ids.push(b.batchId as string)
      if (fail) {
        fail = false
        return HttpResponse.error()
      }
      return HttpResponse.json(saved)
    })
  )
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Phân tích' }))
  await screen.findByLabelText('Điểm Vệ sinh')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Không kết nối được máy chủ')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(ids).toHaveLength(2))
  expect(ids[1]).toBe(ids[0])
  // lượt khác sau khi thành công
  await addPhotos(user)
  await user.click(await screen.findByRole('button', { name: 'Phân tích' }))
  await screen.findByLabelText('Điểm Vệ sinh')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(ids).toHaveLength(3))
  expect(ids[2]).not.toBe(ids[0])
  expect(batches).toHaveLength(0)
})

it('Nhắc nhở (AI): nút mờ khi > 1 ảnh hoặc nội dung trống; gửi đúng body', async () => {
  const { user, batches } = setup()
  await addPhotos(user, 2)
  await user.click(screen.getByRole('checkbox', { name: 'Nhắc nhở' }))
  expect(screen.queryByRole('button', { name: 'Phân tích' })).not.toBeInTheDocument()
  const save = screen.getByRole('button', { name: 'Lưu nhắc nhở' })
  await user.type(screen.getByLabelText('Nội dung nhắc nhở'), 'Chưa đổ rác')
  expect(save).toBeDisabled()
  expect(screen.getByText('Nhắc nhở chỉ kèm tối đa 1 ảnh — hãy bỏ bớt ảnh')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Xóa ảnh 2' }))
  await waitFor(() => expect(save).toBeEnabled())
  expect(
    screen.queryByText('Nhắc nhở chỉ kèm tối đa 1 ảnh — hãy bỏ bớt ảnh')
  ).not.toBeInTheDocument()
  await user.clear(screen.getByLabelText('Nội dung nhắc nhở'))
  expect(save).toBeDisabled()
  await user.type(screen.getByLabelText('Nội dung nhắc nhở'), 'Chưa đổ rác')
  await user.click(save)
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({ mode: 'REMINDER', note: 'Chưa đổ rác', images: ['/9j/'] })
})

it('Bỏ qua chấm cần xác nhận rồi gửi mode SKIP không ảnh', async () => {
  const { user, batches } = setup()
  await user.click(await screen.findByRole('button', { name: 'Bỏ qua chấm' }))
  expect(
    await screen.findByText('Ghi điểm tối đa (Không vi phạm) cho mọi tiêu chí của P101?')
  ).toBeInTheDocument()
  expect(batches).toHaveLength(0)
  const pop = screen
    .getByText('Ghi điểm tối đa (Không vi phạm) cho mọi tiêu chí của P101?')
    .closest('.ant-popover') as HTMLElement
  await user.click(within(pop).getByRole('button', { name: /Xác nhận/ }))
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({ mode: 'SKIP', tab: 'DORM', targetId: 'r1' })
  expect(batches[0]).not.toHaveProperty('images')
})

it('AI hết giờ: hiện thông điệp, Chấm tay thay chuyển sang chấm tay', async () => {
  const { user } = setup()
  server.use(
    http.post('*/api/v1/scoring/ai-analyze', () =>
      HttpResponse.json(
        {
          error: { code: 'ai_timeout', message: 'AI phản hồi quá lâu. Hãy thử lại hoặc chấm tay.' }
        },
        { status: 504 }
      )
    )
  )
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Phân tích' }))
  expect(
    await screen.findByText('AI phản hồi quá lâu. Hãy thử lại hoặc chấm tay.')
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Chấm tay thay' }))
  expect(await screen.findByLabelText('Tiêu chí')).toBeInTheDocument()
})

it('429 rate_limited: hiện thông điệp kèm giờ thử lại', async () => {
  const { user } = setup()
  server.use(
    http.post('*/api/v1/scoring/ai-analyze', () =>
      HttpResponse.json(
        {
          error: {
            code: 'rate_limited',
            message: 'Bạn đã dùng hết lượt AI.',
            details: { retryAt: '2026-12-09T03:05:00.000Z' }
          }
        },
        { status: 429 }
      )
    )
  )
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Phân tích' }))
  expect(await screen.findByText(/Bạn đã dùng hết lượt AI\./)).toBeInTheDocument()
  expect(screen.getByText(/10:05/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Chấm tay thay' })).toBeInTheDocument()
})

async function pickCriterion(user: ReturnType<typeof setup>['user'], name: string) {
  await user.click(await screen.findByLabelText('Tiêu chí'))
  await user.click(await screen.findByTitle(name))
}

it('chấm tay: không có Phân tích; Lưu mờ tới khi có ảnh; gửi MANUAL', async () => {
  const { user, batches } = setup(manual)
  await screen.findByLabelText('Tiêu chí')
  expect(screen.queryByRole('button', { name: 'Phân tích' })).not.toBeInTheDocument()
  await pickCriterion(user, 'Nề nếp')
  const score = await screen.findByLabelText('Điểm')
  await user.clear(score)
  await user.type(score, '7.5')
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled()
  await addPhotos(user)
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({
    mode: 'MANUAL',
    images: ['/9j/'],
    items: [{ criterionId: B, score: 7.5 }]
  })
})

it('chấm tay: Nhắc nhở không cần ảnh', async () => {
  const { user, batches } = setup(manual)
  await pickCriterion(user, 'Nhắc nhở')
  const save = screen.getByRole('button', { name: 'Lưu' })
  expect(save).toBeDisabled()
  await user.type(await screen.findByLabelText('Nội dung nhắc nhở'), 'Khóa cửa')
  await user.click(save)
  await waitFor(() => expect(batches).toHaveLength(1))
  expect(batches[0]).toMatchObject({ mode: 'REMINDER', note: 'Khóa cửa', images: [] })
})
