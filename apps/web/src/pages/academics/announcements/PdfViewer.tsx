import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Skeleton, Typography } from 'antd'
import { loadPdfjs, pdfOptions } from './pdfjs'
import {
  fitRenderScale,
  isUsablePage,
  needsHScroll,
  pageCssHeight,
  pageCssWidth,
  sliceList,
  type PageSize,
  type Slice
} from './pdfLayout'

type PdfDoc = {
  numPages: number
  getPage: (n: number) => Promise<PdfPage>
}
type PdfPage = {
  getViewport: (o: { scale: number; offsetY?: number }) => { width: number; height: number }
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
/** Số trang vẽ sẵn tối đa mỗi lượt (bảng Excel lớn có thể ra hàng trăm trang). */
export const PAGE_BATCH = 60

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
      // Trong hộp thoại, khung cuộn là lớp bọc của Modal: lấy nó làm gốc thì rootMargin mới có tác dụng.
      { root: el.closest('.ant-modal-wrap'), rootMargin: NEAR }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, sticky])
  return near
}

function PdfSliceView({
  doc,
  pageNumber,
  label,
  cssWidth,
  slice,
  pageSize,
  onFail
}: {
  doc: PdfDoc
  pageNumber: number
  label: string
  cssWidth: number
  slice: Slice
  pageSize: PageSize
  onFail: (e: unknown) => void
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const near = useNearViewport(wrap, false)
  const failRef = useRef(onFail)
  failRef.current = onFail

  useEffect(() => {
    const cv = canvas.current
    if (!near || cssWidth <= 0 || !cv) return
    let cancelled = false
    let task: { promise: Promise<void>; cancel: () => void } | null = null
    void (async () => {
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return
        const d = fitRenderScale(cssWidth, slice.height, renderScale(cssWidth))
        const viewport = page.getViewport({
          scale: (cssWidth / pageSize.w) * d,
          offsetY: -slice.top * d
        })
        cv.width = Math.max(1, Math.floor(cssWidth * d))
        cv.height = Math.max(1, Math.floor(slice.height * d))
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
      // Giải phóng bộ nhớ canvas khi lát ra xa khung nhìn hoặc đổi bề rộng.
      cv.width = 0
      cv.height = 0
    }
  }, [near, cssWidth, doc, pageNumber, slice.top, slice.height, pageSize.w])

  return (
    <div
      ref={wrap}
      style={{
        width: cssWidth,
        height: slice.height,
        background: '#fff',
        overflow: 'hidden',
        flexShrink: 0
      }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  )
}

function PdfPageView({
  doc,
  pageNumber,
  total,
  fileName,
  size,
  cssWidth,
  onFail
}: {
  doc: PdfDoc
  pageNumber: number
  total: number
  fileName: string
  size: PageSize
  cssWidth: number
  onFail: (e: unknown) => void
}) {
  const slices = sliceList(pageCssHeight(size, cssWidth))
  const base = `Trang ${pageNumber}/${total} của ${fileName}`
  return (
    <div style={{ boxShadow: '0 0 0 1px rgba(0,0,0,0.12)', width: cssWidth, flexShrink: 0 }}>
      {slices.map((sl, k) => (
        <PdfSliceView
          key={sl.top}
          doc={doc}
          pageNumber={pageNumber}
          label={k === 0 ? base : `${base}, phần ${k + 1}`}
          cssWidth={cssWidth}
          slice={sl}
          pageSize={size}
          onFail={onFail}
        />
      ))}
    </div>
  )
}

/** Hiện mọi trang của một PDF (theo URL) xếp dọc, vẽ lười bằng pdf.js. */
export function PdfViewer({
  url,
  fileName,
  onRefresh,
  converted = false,
  sheet = false
}: {
  url: string
  fileName: string
  /** Bản PDF do máy chủ chuyển từ Word/Excel/PowerPoint (đổi câu báo lỗi). */
  converted?: boolean
  /** Bảng Excel: giữ bề rộng tự nhiên, rộng hơn khung thì cuộn ngang trong khung riêng. */
  sheet?: boolean
  /** Làm tươi dữ liệu để lấy link mới (link ký có hạn). */
  onRefresh?: () => Promise<unknown> | void
}) {
  const box = useRef<HTMLDivElement>(null)
  const urlRef = useRef(url)
  urlRef.current = url
  const [attempt, setAttempt] = useState(0)
  const [doc, setDoc] = useState<PdfDoc | null>(null)
  const [sizes, setSizes] = useState<(PageSize | null)[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const docRef = useRef<PdfDoc | null>(null)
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
    docRef.current = null
    setLoadingMore(false)
    void (async () => {
      try {
        const pdfjs = await loadPdfjs()
        if (dead) return
        const task = pdfjs.getDocument(pdfOptions(urlRef.current))
        destroy = () => void task.destroy()
        const d = (await task.promise) as unknown as PdfDoc
        if (dead) return
        // Chỉ lấy kích thước các trang sắp hiện (tối đa PAGE_BATCH) để giữ chỗ đúng tỷ lệ.
        const rs: (PageSize | null)[] = []
        for (let i = 1; i <= Math.min(d.numPages, PAGE_BATCH); i++) {
          const v = (await d.getPage(i)).getViewport({ scale: 1 })
          rs.push(isUsablePage({ w: v.width, h: v.height }) ? { w: v.width, h: v.height } : null)
          if (dead) return
        }
        docRef.current = d
        setSizes(rs)
        setDoc(d)
      } catch (e) {
        if (dead) return
        setError(
          isPassword(e)
            ? 'Tệp PDF có mật khẩu, hãy tải về để xem.'
            : converted
              ? 'Không hiển thị được tệp (bản xem bị lỗi hoặc liên kết đã hết hạn).'
              : 'Không hiển thị được tệp PDF (tệp hỏng hoặc liên kết đã hết hạn).'
        )
      }
    })()
    return () => {
      dead = true
      destroy?.()
    }
  }, [near, attempt, converted])

  const fail = useCallback(() => setError('Không vẽ được trang PDF. Hãy thử lại hoặc tải về.'), [])

  const showMore = async () => {
    const d = doc
    if (!d || loadingMore) return
    setLoadingMore(true)
    try {
      const from = sizes.length + 1
      const to = Math.min(d.numPages, sizes.length + PAGE_BATCH)
      const more: (PageSize | null)[] = []
      for (let i = from; i <= to; i++) {
        const v = (await d.getPage(i)).getViewport({ scale: 1 })
        more.push(isUsablePage({ w: v.width, h: v.height }) ? { w: v.width, h: v.height } : null)
      }
      if (docRef.current === d) setSizes((r) => [...r, ...more])
    } catch {
      if (docRef.current === d) setError('Không vẽ được trang PDF. Hãy thử lại hoặc tải về.')
    } finally {
      setLoadingMore(false)
    }
  }

  const retry = async () => {
    try {
      await onRefresh?.()
    } catch {
      // Làm tươi lỗi: vẫn thử lại với link hiện có.
    }
    setError(null)
    setAttempt((n) => n + 1)
  }

  const widths = sizes.map((sz) => (sz && width > 0 ? pageCssWidth(sz.w, width, sheet) : null))
  const scroll =
    sheet &&
    needsHScroll(
      widths.filter((w): w is number => w !== null),
      width
    )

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
          {scroll && (
            <Typography.Text type="secondary">Bảng rộng: cuộn ngang để xem hết.</Typography.Text>
          )}
          {sizes.length >= doc.numPages && sizes.every((s) => s === null) && (
            <Typography.Text type="secondary">Tệp này không có nội dung để hiện.</Typography.Text>
          )}
          {widths.some((w) => w !== null) && (
            <div
              {...(scroll
                ? { role: 'region', 'aria-label': `Bảng ${fileName}, cuộn ngang`, tabIndex: 0 }
                : {})}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxWidth: '100%',
                overflowX: scroll ? 'auto' : 'hidden',
                // Màn rộng: giữ thanh cuộn ngang trong tầm mắt thay vì ở đáy bảng dài.
                ...(scroll && width >= 600 ? { maxHeight: '75vh', overflowY: 'auto' } : {})
              }}
            >
              {sizes.map((sz, i) =>
                sz && widths[i] ? (
                  <PdfPageView
                    key={i}
                    doc={doc}
                    pageNumber={i + 1}
                    total={doc.numPages}
                    fileName={fileName}
                    size={sz}
                    cssWidth={widths[i]!}
                    onFail={fail}
                  />
                ) : null
              )}
            </div>
          )}
          {sizes.length < doc.numPages && (
            <div
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
                justifyContent: 'center'
              }}
            >
              <Typography.Text type="secondary">
                {`Đang hiện ${sizes.length}/${doc.numPages} trang`}
              </Typography.Text>
              <Button loading={loadingMore} onClick={() => void showMore()}>
                {`Hiện tiếp ${PAGE_BATCH} trang`}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
