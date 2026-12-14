/// <reference types="vitest/config" />
import { createRequire } from 'node:module'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const apiProxy = {
  '/api': {
    target: process.env.SOTD_API_PROXY ?? 'http://localhost:3000',
    changeOrigin: true
  }
}

const toBytes = (c: Uint8Array | string): Uint8Array =>
  typeof c === 'string' ? new TextEncoder().encode(c) : c

/**
 * Tài nguyên pdf.js phục vụ từ chính web (CSP connect-src/script-src 'self'): phông chuẩn (Arial/Times không nhúng)
 * ở /pdfjs/standard_fonts/ và bộ giải mã JBIG2/JPEG2000 bằng JS thuần ở /pdfjs/wasm/. Dev qua middleware, build xuất vào dist.
 */
function pdfjsStaticAssets(): Plugin {
  const root = () => dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  // URL công khai -> [thư mục nguồn, lọc tên tệp]
  const MAP: Record<string, [string, (n: string) => boolean]> = {
    '/pdfjs/standard_fonts/': ['standard_fonts', (n) => !n.startsWith('LICENSE')],
    '/pdfjs/wasm/': ['wasm', (n) => n.endsWith('_nowasm_fallback.js')]
  }
  return {
    name: 'sotd-pdfjs-static-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0] ?? '')
        const hit = Object.entries(MAP).find(([prefix]) => path.startsWith(prefix))
        if (!hit || path.includes('..')) return next()
        try {
          const name = path.slice(hit[0].length)
          if (!hit[1][1](name)) return next()
          res.setHeader(
            'Content-Type',
            name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'
          )
          res.end(readFileSync(join(root(), hit[1][0], name)))
        } catch {
          next()
        }
      })
    },
    generateBundle() {
      for (const [prefix, [dir, keep]] of Object.entries(MAP)) {
        for (const name of readdirSync(join(root(), dir)).filter(keep)) {
          this.emitFile({
            type: 'asset',
            fileName: `${prefix.slice(1)}${name}`,
            source: readFileSync(join(root(), dir, name))
          })
        }
      }
    }
  }
}

/** `vite preview` không nén; production (reverse proxy) có nén. Nén gzip để số đo e2e đại diện. */
function previewGzip(): Plugin {
  return {
    name: 'sotd-preview-gzip',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0] ?? ''
        if (!/\.(m?js|css|html|svg|json|webmanifest)$/.test(path) && path !== '/') return next()
        if (!String(req.headers['accept-encoding'] ?? '').includes('gzip')) return next()
        const chunks: Uint8Array[] = []
        let status = 200
        let headers: Record<string, number | string | string[]> = {}
        const write = res.write.bind(res)
        const end = res.end.bind(res)
        const writeHead = res.writeHead.bind(res)
        res.writeHead = ((code: number, h?: unknown) => {
          status = code
          if (h && typeof h === 'object' && !Array.isArray(h))
            headers = { ...(h as typeof headers) }
          return res
        }) as typeof res.writeHead
        res.write = ((chunk: Uint8Array | string) => {
          chunks.push(toBytes(chunk))
          return true
        }) as typeof res.write
        res.end = ((chunk?: Uint8Array | string) => {
          if (chunk) chunks.push(toBytes(chunk))
          const body = Uint8Array.from(chunks.flatMap((c) => Array.from(c)))
          const out =
            status === 200 && body.length > 0 && !res.getHeader('content-encoding')
              ? gzipSync(body)
              : body
          if (out !== body) {
            res.setHeader('Content-Encoding', 'gzip')
            res.setHeader('Vary', 'Accept-Encoding')
          }
          delete headers['Content-Length']
          delete headers['content-length']
          res.removeHeader('Content-Length')
          writeHead(status, headers)
          write(out)
          return end()
        }) as typeof res.end
        next()
      })
    }
  }
}

export default defineConfig({
  plugins: [react(), pdfjsStaticAssets(), previewGzip()],
  server: {
    port: 5173,
    proxy: apiProxy
  },
  preview: {
    proxy: apiProxy
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    // antd Select/Modal chậm trong jsdom khi cả bộ test chạy song song.
    testTimeout: 60_000,
    // Giới hạn worker: 12 luồng làm antd/jsdom quá tải và gây quá thời gian giả.
    maxWorkers: 4
  }
})
