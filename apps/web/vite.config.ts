/// <reference types="vitest/config" />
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

/** `vite preview` không nén; production (reverse proxy) có nén. Nén gzip để số đo e2e đại diện. */
function previewGzip(): Plugin {
  return {
    name: 'sotd-preview-gzip',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0] ?? ''
        if (!/\.(js|css|html|svg|json|webmanifest)$/.test(path) && path !== '/') return next()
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
  plugins: [react(), previewGzip()],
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
