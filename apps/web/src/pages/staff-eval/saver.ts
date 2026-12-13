/**
 * Bộ lưu nối tiếp: không bao giờ hai lần ghi song song, revision luôn lấy từ `base` lúc gửi,
 * 409 thì lấy bản mới, ghép 3 chiều rồi gửi lại đúng một lần. Không phụ thuộc React.
 */

/** Thời gian (ms); test có thể rút ngắn. */
export const timing = { autosaveMs: 4000, retryMs: 15000, leaveWaitMs: 5000 }

/**
 * conflict: 409 lệch revision. status: 409 sai trạng thái (đã nộp từ máy khác).
 * network: mất mạng hoặc 5xx (tự thử lại). client: 4xx khác, không tự gửi lại khi chưa sửa.
 * auth: hết phiên, dừng hẳn.
 */
export type SaveFailure = 'conflict' | 'status' | 'network' | 'client' | 'auth'

export class SaveError extends Error {
  constructor(
    readonly kind: SaveFailure,
    message: string
  ) {
    super(message)
  }
}

export type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: number }
  | { kind: 'failed'; message: string; retrying: boolean }
  | { kind: 'conflict'; message: string }

export interface SaverState<D, S> {
  base: S
  draft: D
  status: SaveStatus
}

export interface SaverDeps<D, S> {
  /** Ghi `draft` lên máy chủ với revision của `base`; ném `SaveError`. */
  put(draft: D, base: S): Promise<S>
  fetchLatest(): Promise<S>
  /** Gửi khi đóng/ẩn trang (fetch keepalive); không chờ kết quả. */
  putKeepalive?(draft: D, base: S): void
  revisionOf(s: S): number
  isDirty(draft: D, base: S): boolean
  merge(draft: D, oldBase: S, fresh: S): D
  isValid(draft: D): boolean
  /** Form dựng từ bản máy chủ (để `discard`). */
  draftOf(base: S): D
  /** Sau mỗi thay đổi: ghi hoặc xóa nháp trong máy. */
  persist?(state: SaverState<D, S>): void
  /** false khi phiên đã kết thúc (đăng xuất, 401): không lưu, không ghi nháp. */
  alive?(): boolean
}

export interface SaverOptions {
  /** Tự lưu theo hẹn giờ; tắt thì chỉ lưu khi gọi `save`/`flush`. */
  autosave: boolean
  /** 409: ghép rồi gửi lại một lần (tắt thì chỉ ghép và báo). */
  retryOnConflict: boolean
}

export class Saver<D, S> {
  private state: SaverState<D, S>
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private running: Promise<boolean> | null = null
  private paused = false
  private disposed = false
  private dead = false
  /** Số lượt bỏ nháp: kết quả của lượt gửi bắt đầu trước đó bị bỏ qua. */
  private generation = 0
  /** Form đã gửi và máy chủ đã nhận, nhưng máy chủ trả khác (chuẩn hóa): không gửi lại khi chưa có gì mới. */
  private lastSaved: D | null = null
  /** Form bị máy chủ từ chối (4xx): không tự gửi lại cho tới khi người dùng sửa. */
  private rejected: D | null = null

  constructor(
    private deps: SaverDeps<D, S>,
    initial: { base: S; draft: D },
    private opts: SaverOptions
  ) {
    this.state = { ...initial, status: { kind: 'idle' } }
  }

  // ---- đọc ----
  getState = () => this.state
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  get revision() {
    return this.deps.revisionOf(this.state.base)
  }
  get dirty() {
    return this.deps.isDirty(this.state.draft, this.state.base)
  }
  private get valid() {
    return this.deps.isValid(this.state.draft)
  }
  private get usable() {
    return !this.dead && this.deps.alive?.() !== false
  }

  private set(p: Partial<SaverState<D, S>>) {
    this.state = { ...this.state, ...p }
    if (this.usable) this.deps.persist?.(this.state)
    for (const l of this.listeners) l()
  }

  // ---- sửa ----
  edit(fn: (d: D) => D) {
    const k = this.state.status.kind
    const stale = k === 'conflict' || (k === 'failed' && !this.state.status.retrying)
    this.set({
      draft: fn(this.state.draft),
      ...(stale ? { status: { kind: 'idle' } as SaveStatus } : {})
    })
    this.schedule()
  }

  /** Bản mới từ máy chủ (tải lại, đề nghị mới, có mạng lại): ghép phần đang nhập vào. */
  adopt(fresh: S): boolean {
    if (this.deps.revisionOf(fresh) <= this.revision) return false
    const draft = this.deps.merge(this.state.draft, this.state.base, fresh)
    this.set({ base: fresh, draft })
    this.schedule()
    return true
  }

  /**
   * Bỏ thật phần chưa lưu: form về bản máy chủ, xóa nháp trong máy, không gửi gì, bỏ kết quả đang bay.
   * Dùng được tiếp bình thường sau đó (không có cờ vĩnh viễn).
   */
  discard() {
    this.clearTimers()
    this.generation++
    this.lastSaved = this.rejected = null
    this.set({ draft: this.deps.draftOf(this.state.base), status: { kind: 'idle' } })
  }

  setPaused(p: boolean) {
    this.paused = p
    if (p) this.clearTimers()
    else this.schedule()
  }

  // ---- hẹn giờ ----
  private clearTimers() {
    if (this.timer) clearTimeout(this.timer)
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.timer = this.retryTimer = null
  }
  private schedule() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.opts.autosave || this.paused || this.disposed || !this.usable) return
    if (this.state.status.kind === 'conflict') return // chờ người dùng sửa tiếp
    if (this.retryTimer) return // đã có hẹn thử lại, không lặp dồn
    const d = this.state.draft
    if (!this.dirty || !this.valid || d === this.lastSaved || d === this.rejected) return
    this.timer = setTimeout(() => void this.save(), timing.autosaveMs)
  }

  /** Có mạng lại: thử ngay nếu lần trước lỗi mạng. */
  online() {
    if (this.state.status.kind === 'failed' && this.state.status.retrying) {
      if (this.retryTimer) clearTimeout(this.retryTimer)
      this.retryTimer = null
      void this.save()
    }
  }

  /** Đóng hoặc ẩn trang. */
  hide() {
    if (!this.opts.autosave || this.running || this.paused || !this.usable) return
    if (this.dirty && this.valid) this.deps.putKeepalive?.(this.state.draft, this.state.base)
  }

  /** Gắn lại sau khi dispose (React StrictMode chạy hủy rồi gắn lại). */
  revive() {
    this.disposed = false
    this.schedule()
  }

  dispose() {
    this.clearTimers()
    this.disposed = true
    // Rời trang trong app: lưu nốt nếu còn gì (không báo gì lên giao diện).
    if (this.opts.autosave && !this.paused && !this.running && this.usable) {
      if (this.dirty && this.valid) void this.start()
    }
  }

  // ---- lưu ----
  /** Một lượt lưu nếu còn thay đổi (hẹn giờ gọi). true chỉ khi máy chủ đã có đủ. */
  async save(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.running) await this.running
    if (!this.dirty) return true
    if (!this.valid || !this.usable || this.state.draft === this.lastSaved) return false
    return this.start()
  }

  /**
   * Hủy hẹn, chờ lượt đang chạy, lưu cho tới khi hết thay đổi. true = máy chủ đã có đủ;
   * không bao giờ true khi vẫn còn khác bản máy chủ. `force`: lưu ít nhất một lần.
   */
  async flush(force = false): Promise<boolean> {
    this.clearTimers()
    let first = force // chặng chưa từng lưu
    for (;;) {
      if (this.running) await this.running
      if (!this.valid || !this.usable) return false // ô sai (kể cả khi chưa khác bản máy chủ)
      if (!this.dirty && !first) return true
      if (!first && this.state.draft === this.lastSaved) return false
      first = false
      if (!(await this.start())) return false
    }
  }

  private start(): Promise<boolean> {
    const p = this.run().finally(() => {
      this.running = null
      this.schedule()
    })
    this.running = p
    return p
  }

  private conflictMessage = 'Phiếu vừa được cập nhật, hãy tải lại'

  private async run(): Promise<boolean> {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    const gen = this.generation
    this.set({ status: { kind: 'saving' } })
    let sent = this.state.draft
    try {
      let fresh: S
      try {
        fresh = await this.deps.put(sent, this.state.base)
      } catch (e) {
        if (!(e instanceof SaveError) || e.kind !== 'conflict') throw e
        const latest = await this.deps.fetchLatest()
        if (gen !== this.generation) return this.stale(latest)
        const merged = this.deps.merge(this.state.draft, this.state.base, latest)
        this.set({ base: latest, draft: merged })
        if (!this.opts.retryOnConflict) {
          this.set({ status: { kind: 'conflict', message: e.message || this.conflictMessage } })
          return false
        }
        if (!this.deps.isDirty(merged, latest)) {
          this.set({ status: { kind: 'saved', at: Date.now() } })
          return true
        }
        if (!this.deps.isValid(merged)) {
          this.set({ status: { kind: 'conflict', message: e.message || this.conflictMessage } })
          return false
        }
        sent = this.state.draft
        fresh = await this.deps.put(sent, this.state.base) // đúng một lần
      }
      if (gen !== this.generation) return this.stale(fresh)
      const base = this.deps.revisionOf(fresh) > this.revision ? fresh : this.state.base
      this.lastSaved = sent
      this.rejected = null
      this.set({ base, status: { kind: 'saved', at: Date.now() } })
      return true
    } catch (e) {
      if (gen !== this.generation) return true // đã bỏ nháp: kết quả này không còn nghĩa
      return this.failed(
        e instanceof SaveError ? e : new SaveError('network', 'Chưa lưu được'),
        sent
      )
    }
  }

  /** Lượt gửi đã bị bỏ nháp: chỉ nhận revision mới (máy chủ đã ghi), không đụng form. */
  private stale(fresh: S): boolean {
    this.adopt(fresh)
    return true
  }

  private async failed(err: SaveError, sent: D): Promise<boolean> {
    switch (err.kind) {
      case 'conflict':
        this.set({ status: { kind: 'conflict', message: err.message || this.conflictMessage } })
        return false
      case 'auth':
        this.dead = true
        this.clearTimers()
        this.set({ status: { kind: 'failed', message: err.message, retrying: false } })
        return false
      case 'status':
        // Đổi trạng thái từ nơi khác (vd. đã nộp từ thiết bị khác): lấy bản mới, không "sẽ thử lại".
        try {
          this.adopt(await this.deps.fetchLatest())
        } catch {
          // giữ nguyên
        }
        this.rejected = this.state.draft
        this.set({ status: { kind: 'failed', message: err.message, retrying: false } })
        return false
      case 'client':
        this.rejected = sent // 4xx: chờ người dùng sửa nội dung
        this.set({ status: { kind: 'failed', message: err.message, retrying: false } })
        return false
      default: {
        const retrying = !this.disposed
        this.set({ status: { kind: 'failed', message: err.message, retrying } })
        if (retrying) {
          this.retryTimer = setTimeout(() => {
            this.retryTimer = null
            void this.save()
          }, timing.retryMs)
        }
        return false
      }
    }
  }
}
