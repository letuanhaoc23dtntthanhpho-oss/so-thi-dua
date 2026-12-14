import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Skeleton, Typography } from 'antd'
import { loadPdfjs, pdfOptions } from './pdfjs'

type PdfDoc = {
  numPages: number
  getPage: (n: number) => Promise<PdfPage>
}
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number }
  render: (o: {
    canvasContext: CanvasRenderingContext2D
    viewport: { width: number; height: number }
    canvas?: HTMLCanvasElement
  }) => { promise: Promise<void>; cancel: () => void }
  cleanup?: () => void
}

/** Màn hẹp (điện thoại) chữ rất nhỏ: vẽ 3 lần để phóng to vẫn đọc được; màn rộng tối đa 2 cho nhẹ. */
const renderScale = (width: number) => (width < 600 ? 3 : Math.min(window.devicePixelRatio || 1, 2))
const NEAR = '800px 0px'

const isPassword = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { name?: string }).name === 'PasswordException'
const isCancel = (e: unknown) =>
  typeof e === 'object' &&
  e !== null &&
  ['RenderingCancelledException', 'AbortException'].includes((e as { name?: string }).name ?? '')

/** Quan sát phần tử vào/ra gần khung nhìn. Không có IntersectionObserver ⇒ coi như luôn nhìn thấy. */
function useNearViewport(ref: React.RefObject<HTMLElement | null>, sticky: boolean): boolean {
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1]
        if (!last) return
        if (last.isIntersecting) setNear(true)
        else if (!sticky) setNear(false)
      },
      { rootMargin: NEAR }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, sticky])
  return near
}

function PdfPageView({
  doc,
  pageNumber,
  total,
  fileName,
  ratio,
  width,
  onFail
}: {
  doc: PdfDoc
  pageNumber: number
  total: number
  fileName: string
  ratio: number
  width: number
  onFail: (e: unknown) => void
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const near = useNearViewport(wrap, false)
  const failRef = useRef(onFail)
  failRef.current = onFail

  useEffect(() => {
    const cv = canvas.current
    if (!near || width <= 0 || !cv) return
    let cancelled = false
    let task: { promise: Promise<void>; cancel: () => void } | null = null
    void (async () => {
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return
        const base = page.getViewport({ scale: 1 })
        const dpr = renderScale(width)
        const viewport = page.getViewport({ scale: (width / base.width) * dpr })
        cv.width = Math.floor(viewport.width)
        cv.height = Math.floor(viewport.height)
        const ctx = cv.getContext('2d')
        if (!ctx) throw new Error('canvas')
        task = page.render({ canvasContext: ctx, viewport, canvas: cv })
        await task.promise
        page.cleanup?.()
      } catch (e) {
        if (!cancelled && !isCancel(e)) failRef.current(e)
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
      // Giải phóng bộ nhớ canvas khi trang ra xa khung nhìn hoặc đổi bề rộng.
      cv.width = 0
      cv.height = 0
    }
  }, [near, width, doc, pageNumber])

  return (
    <div
      ref={wrap}
      style={{
        width: '100%',
        aspectRatio: String(ratio),
        background: '#fff',
        boxShadow: '0 0 0 1px rgba(0,0,0,0.12)',
        overflow: 'hidden'
      }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Trang ${pageNumber}/${total} của ${fileName}`}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  )
}

/** Hiện mọi trang của một PDF (theo URL) xếp dọc, vẽ lười bằng pdf.js. */
export function PdfViewer({
  url,
  fileName,
  onRefresh
}: {
  url: string
  fileName: string
  /** Làm tươi dữ liệu để lấy link mới (link ký có hạn). */
  onRefresh?: () => Promise<unknown> | void
}) {
  const box = useRef<HTMLDivElement>(null)
  const urlRef = useRef(url)
  urlRef.current = url
  const [attempt, setAttempt] = useState(0)
  const [doc, setDoc] = useState<PdfDoc | null>(null)
  const [ratios, setRatios] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)
  const [width, setWidth] = useState(0)
  // Chỉ nạp tài liệu khi khối đã gần vào khung nhìn (nhiều tệp vẫn nhẹ); đã nạp thì giữ.
  const near = useNearViewport(box, true)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setWidth(Math.floor(el.clientWidth))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let dead = false
    let destroy: (() => void) | null = null
    setError(null)
    setDoc(null)
    void (async () => {
      try {
        const pdfjs = await loadPdfjs()
        if (dead) return
        const task = pdfjs.getDocument(pdfOptions(urlRef.current))
        destroy = () => void task.destroy()
        const d = (await task.promise) as unknown as PdfDoc
        if (dead) return
        // Kích thước mọi trang trước khi hiện để giữ chỗ đúng tỷ lệ, không nhảy trang.
        const rs: number[] = []
        for (let i = 1; i <= d.numPages; i++) {
          const v = (await d.getPage(i)).getViewport({ scale: 1 })
          rs.push(v.width / v.height)
          if (dead) return
        }
        setRatios(rs)
        setDoc(d)
      } catch (e) {
        if (dead) return
        setError(
          isPassword(e)
            ? 'Tệp PDF có mật khẩu, hãy tải về để xem.'
            : 'Không hiển thị được tệp PDF (tệp hỏng hoặc liên kết đã hết hạn).'
        )
      }
    })()
    return () => {
      dead = true
      destroy?.()
    }
  }, [near, attempt])

  const fail = useCallback(() => setError('Không vẽ được trang PDF. Hãy thử lại hoặc tải về.'), [])

  const retry = async () => {
    try {
      await onRefresh?.()
    } catch {
      // Làm tươi lỗi: vẫn thử lại với link hiện có.
    }
    setError(null)
    setAttempt((n) => n + 1)
  }

  return (
    <div ref={box} style={{ width: '100%', minWidth: 0 }}>
      {error ? (
        <div
          role="alert"
          style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <Typography.Text type="danger">{error}</Typography.Text>
          <Button size="small" onClick={() => void retry()}>
            Thử lại
          </Button>
        </div>
      ) : !doc ? (
        <div aria-busy="true" aria-label={`Đang tải ${fileName}`}>
          <Skeleton.Node active style={{ width: '100%', height: 240 }}>
            {' '}
          </Skeleton.Node>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ratios.map((r, i) => (
            <PdfPageView
              key={i}
              doc={doc}
              pageNumber={i + 1}
              total={ratios.length}
              fileName={fileName}
              ratio={r}
              width={width}
              onFail={fail}
            />
          ))}
        </div>
      )}
    </div>
  )
}
