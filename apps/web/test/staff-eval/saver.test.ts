import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Saver, SaveError, timing, type SaverDeps } from '../../src/pages/staff-eval/saver'

interface S {
  rev: number
  a: string
  b: string
}
interface D {
  a: string
  b: string
}

/** Máy chủ giả: kiểm revision, mỗi lần ghi tăng revision; có thể giữ phản hồi để điều khiển thời điểm về. */
function setup(opts: { autosave?: boolean; retryOnConflict?: boolean } = {}) {
  let server: S = { rev: 1, a: '', b: '' }
  const calls: { rev: number; draft: D }[] = []
  const gates: (() => void)[] = []
  let hold = false
  let failNext: SaveError[] = []
  let inflight = 0
  let maxInflight = 0
  const persisted: { dirty: boolean; rev: number }[] = []
  const deps: SaverDeps<D, S> = {
    async put(draft, base) {
      inflight++
      maxInflight = Math.max(maxInflight, inflight)
      calls.push({ rev: base.rev, draft })
      try {
        if (hold) await new Promise<void>((r) => gates.push(r))
        const f = failNext.shift()
        if (f) throw f
        if (base.rev !== server.rev) throw new SaveError('conflict', 'Phiếu vừa được cập nhật')
        server = { rev: server.rev + 1, a: draft.a.trim(), b: draft.b.trim() }
        return server
      } finally {
        inflight--
      }
    },
    async fetchLatest() {
      return server
    },
    revisionOf: (s) => s.rev,
    isDirty: (d, s) => d.a.trim() !== s.a || d.b.trim() !== s.b,
    merge: (d, old, fresh) => ({
      a: d.a.trim() !== old.a ? d.a : fresh.a,
      b: d.b.trim() !== old.b ? d.b : fresh.b
    }),
    isValid: (d) => !d.a.includes('!'),
    draftOf: (s) => ({ a: s.a, b: s.b }),
    persist: (st) =>
      persisted.push({
        dirty: st.draft.a.trim() !== st.base.a || st.draft.b.trim() !== st.base.b,
        rev: st.base.rev
      })
  }
  const saver = new Saver<D, S>(
    deps,
    { base: server, draft: { a: '', b: '' } },
    { autosave: opts.autosave ?? true, retryOnConflict: opts.retryOnConflict ?? true }
  )
  return {
    saver,
    calls,
    persisted,
    get server() {
      return server
    },
    setServer: (s: S) => (server = s),
    hold: (v: boolean) => (hold = v),
    release: () => gates.splice(0).forEach((g) => g()),
    fail: (...e: SaveError[]) => (failNext = e),
    get maxInflight() {
      return maxInflight
    }
  }
}
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  timing.autosaveMs = 4000
  timing.retryMs = 15000
})
afterEach(() => vi.useRealTimers())

it('tự lưu sau 4 giây ngừng gõ; gõ tiếp thì đếm lại; chữ chưa hợp lệ không gửi', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  await tick(3000)
  t.saver.edit((d) => ({ ...d, a: 'xy' }))
  await tick(3000)
  expect(t.calls).toHaveLength(0)
  await tick(1100)
  expect(t.calls).toHaveLength(1)
  t.saver.edit((d) => ({ ...d, a: 'xy!' }))
  await tick(20_000)
  expect(t.calls).toHaveLength(1)
})

it('gõ trong lúc đang gửi: không gửi chồng, base lấy thẳng từ phản hồi, lần sau dùng revision mới', async () => {
  const t = setup()
  t.hold(true)
  t.saver.edit((d) => ({ ...d, a: 'một' }))
  await tick(4100)
  expect(t.calls).toHaveLength(1)
  t.saver.edit((d) => ({ ...d, a: 'một hai' }))
  await tick(5000) // hẹn giờ chạy khi lượt đầu chưa về: phải chờ
  expect(t.calls).toHaveLength(1)
  t.hold(false)
  t.release()
  await tick(100)
  // lượt hai chờ lượt một xong rồi mới đi, với revision lấy từ phản hồi lượt một
  expect(t.calls.map((c) => c.rev)).toEqual([1, 2])
  expect(t.saver.revision).toBe(3)
  expect(t.saver.dirty).toBe(false)
  expect(t.maxInflight).toBe(1)
})

it('nộp khi đang gửi: flush chờ lượt đang bay rồi lưu phần còn lại, trả revision mới nhất', async () => {
  const t = setup()
  t.hold(true)
  t.saver.edit((d) => ({ ...d, a: 'một' }))
  await tick(4100)
  t.saver.edit((d) => ({ ...d, b: 'hai' }))
  const flushed = t.saver.flush()
  t.hold(false)
  t.release()
  await expect(flushed).resolves.toBe(true)
  expect(t.calls.map((c) => c.rev)).toEqual([1, 2])
  expect(t.saver.revision).toBe(3)
  expect(t.server).toMatchObject({ a: 'một', b: 'hai' })
  expect(t.maxInflight).toBe(1)
})

it('flush khi có ô chưa hợp lệ: false, không gửi', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: '!' }))
  await expect(t.saver.flush()).resolves.toBe(false)
  expect(t.calls).toHaveLength(0)
})

it('409: lấy bản mới, ghép 3 chiều (ô mình sửa giữ, ô còn lại lấy của máy chủ), gửi lại đúng một lần', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: 'của tôi' }))
  t.setServer({ rev: 7, a: '', b: 'từ điện thoại' })
  await tick(4100)
  expect(t.calls.map((c) => c.rev)).toEqual([1, 7])
  expect(t.server).toMatchObject({ rev: 8, a: 'của tôi', b: 'từ điện thoại' })
  expect(t.saver.getState().draft).toEqual({ a: 'của tôi', b: 'từ điện thoại' })
  expect(t.saver.dirty).toBe(false)
})

it('409 hai lần: dừng, báo xung đột, không lặp', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  t.setServer({ rev: 5, a: '', b: '' })
  t.fail(new SaveError('conflict', 'lệch'), new SaveError('conflict', 'lệch lần hai'))
  await tick(4100)
  expect(t.calls).toHaveLength(2)
  expect(t.saver.getState().status.kind).toBe('conflict')
  await tick(60_000)
  expect(t.calls).toHaveLength(2)
})

it('409 khi không tự gửi lại (trang đánh giá): ghép và báo, không gửi lần hai', async () => {
  const t = setup({ autosave: false, retryOnConflict: false })
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  t.setServer({ rev: 5, a: '', b: 'y' })
  await expect(t.saver.flush()).resolves.toBe(false)
  expect(t.calls).toHaveLength(1)
  expect(t.saver.getState().draft).toEqual({ a: 'x', b: 'y' })
  expect(t.saver.revision).toBe(5)
})

it('mất mạng rồi có lại: thử lại sau 15 giây, không dồn; sự kiện online thử ngay', async () => {
  const t = setup()
  t.fail(new SaveError('network', 'mất mạng'), new SaveError('network', 'mất mạng'))
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  await tick(4100)
  expect(t.calls).toHaveLength(1)
  expect(t.saver.getState().status).toMatchObject({ kind: 'failed', retrying: true })
  t.saver.edit((d) => ({ ...d, a: 'xy' })) // gõ tiếp khi đang chờ thử lại
  await tick(14_000)
  expect(t.calls).toHaveLength(1)
  await tick(1500)
  expect(t.calls).toHaveLength(2) // lần thử lại cũng lỗi
  t.saver.online() // có mạng lại: thử ngay
  await tick(0)
  expect(t.calls).toHaveLength(3)
  expect(t.saver.dirty).toBe(false)
  await tick(60_000)
  expect(t.calls).toHaveLength(3)
})

it('rời trang khi phản hồi chưa về: không báo lên giao diện, nháp trong máy được dọn khi lưu xong', async () => {
  const t = setup()
  const seen = vi.fn()
  const off = t.saver.subscribe(seen)
  t.hold(true)
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  await tick(4100)
  off()
  t.saver.dispose()
  seen.mockClear()
  t.hold(false)
  t.release()
  await tick(0)
  expect(seen).not.toHaveBeenCalled()
  expect(t.persisted.at(-1)).toEqual({ dirty: false, rev: 2 })
  expect(t.calls).toHaveLength(1)
})

it('bỏ thay đổi: form về bản máy chủ, không gửi gì; kết quả bay về sau bị bỏ; dùng tiếp được bình thường', async () => {
  const t = setup()
  t.hold(true)
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  await tick(4100) // đã gửi một lượt
  t.saver.discard()
  t.hold(false)
  t.release()
  await tick(0)
  expect(t.saver.getState().draft).toEqual({ a: 'x', b: '' }) // máy chủ đã nhận lượt đó: base mới, form theo base
  expect(t.saver.dirty).toBe(false)
  // sau discard: sửa, tự lưu, flush đều chạy
  t.saver.edit((d) => ({ ...d, b: 'lại' }))
  await tick(4100)
  expect(t.server.b).toBe('lại')
  t.saver.edit((d) => ({ ...d, b: 'lại nữa' }))
  await expect(t.saver.flush()).resolves.toBe(true)
  expect(t.server.b).toBe('lại nữa')
})

it('flush không trả true khi vẫn còn khác bản máy chủ (máy chủ không nhận như đã gửi)', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  // máy chủ "quên" phần a: phản hồi không chứa a
  const deps = (t.saver as unknown as { deps: SaverDeps<D, S> }).deps
  deps.put = async (_d, base) => ({ rev: base.rev + 1, a: '', b: '' })
  await expect(t.saver.flush()).resolves.toBe(false)
  await tick(30_000)
  expect(t.saver.dirty).toBe(true)
})

it('4xx (client): không tự gửi lại cho tới khi người dùng sửa', async () => {
  const t = setup()
  t.fail(new SaveError('client', 'Dữ liệu không hợp lệ'))
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  await tick(4100)
  expect(t.saver.getState().status).toMatchObject({
    kind: 'failed',
    retrying: false,
    message: 'Dữ liệu không hợp lệ'
  })
  await tick(60_000)
  expect(t.calls).toHaveLength(1)
  t.saver.edit((d) => ({ ...d, a: 'xy' }))
  await tick(4100)
  expect(t.calls).toHaveLength(2)
  expect(t.saver.dirty).toBe(false)
})

it('hết phiên (auth): dừng hẳn, không thử lại, dispose không lưu', async () => {
  const t = setup()
  t.fail(new SaveError('auth', 'Vui lòng đăng nhập'))
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  await tick(4100)
  const n = t.persisted.length
  t.saver.edit((d) => ({ ...d, a: 'xy' }))
  await tick(60_000)
  t.saver.dispose()
  await tick(0)
  expect(t.calls).toHaveLength(1)
  expect(t.persisted).toHaveLength(n) // không ghi nháp trở lại
})

it('phiên đã kết thúc (alive = false): dispose không lưu, không ghi nháp', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  const deps = (t.saver as unknown as { deps: SaverDeps<D, S> }).deps
  deps.alive = () => false
  const n = t.persisted.length
  t.saver.dispose()
  await tick(5000)
  t.saver.edit((d) => ({ ...d, a: 'xy' }))
  expect(t.calls).toHaveLength(0)
  expect(t.persisted).toHaveLength(n)
})

it('đã nộp từ máy khác (status): lấy bản mới, báo rõ, không "sẽ thử lại"', async () => {
  const t = setup()
  t.fail(new SaveError('status', 'Phiếu đã được nộp từ thiết bị khác'))
  t.setServer({ rev: 6, a: 'máy khác', b: '' })
  t.saver.edit((d) => ({ ...d, b: 'x' }))
  await tick(4100)
  expect(t.saver.getState().status).toEqual({
    kind: 'failed',
    message: 'Phiếu đã được nộp từ thiết bị khác',
    retrying: false
  })
  expect(t.saver.revision).toBe(6)
  await tick(60_000)
  expect(t.calls).toHaveLength(1)
})

it('bản mới từ ngoài (adopt): ghép, bỏ qua bản cũ hơn', async () => {
  const t = setup()
  t.saver.edit((d) => ({ ...d, a: 'mine' }))
  expect(t.saver.adopt({ rev: 4, a: '', b: 'khác' })).toBe(true)
  expect(t.saver.getState().draft).toEqual({ a: 'mine', b: 'khác' })
  expect(t.saver.adopt({ rev: 3, a: 'cũ', b: 'cũ' })).toBe(false)
})

it('ẩn trang: gửi keepalive một lần khi còn thay đổi hợp lệ, giữ nguyên nháp', async () => {
  const t = setup()
  const ka = vi.fn()
  ;(t.saver as unknown as { deps: SaverDeps<D, S> }).deps.putKeepalive = ka
  t.saver.edit((d) => ({ ...d, a: 'x' }))
  t.saver.hide()
  expect(ka).toHaveBeenCalledTimes(1)
  expect(t.saver.dirty).toBe(true)
})
