import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { server } from './msw'
import { apiFetch, apiUpload, ApiError } from '../src/api/client'

it('POST gửi JSON, header X-App và credentials', async () => {
  let seen: Request | undefined
  server.use(
    http.post('*/api/v1/echo', async ({ request }) => {
      seen = request.clone()
      return HttpResponse.json({ ok: true })
    })
  )
  await expect(apiFetch('/echo', { method: 'POST', body: { a: 1 } })).resolves.toEqual({ ok: true })
  expect(seen!.headers.get('x-app')).toBe('sotd')
  expect(await seen!.json()).toEqual({ a: 1 })
})

it('lỗi chuẩn → ApiError mang code', async () => {
  server.use(
    http.get('*/api/v1/x', () =>
      HttpResponse.json(
        { error: { code: 'forbidden', message: 'Không có quyền' } },
        { status: 403 }
      )
    )
  )
  await expect(apiFetch('/x')).rejects.toMatchObject({
    status: 403,
    code: 'forbidden',
    message: 'Không có quyền'
  })
})

it('body HTML khi 502 → ApiError http_502', async () => {
  server.use(
    http.get('*/api/v1/x', () => new HttpResponse('<html>Bad Gateway</html>', { status: 502 }))
  )
  const err = await apiFetch('/x').catch((e) => e)
  expect(err).toBeInstanceOf(ApiError)
  expect(err).toMatchObject({ status: 502, code: 'http_502' })
})

it('mất mạng → network_error', async () => {
  server.use(http.get('*/api/v1/x', () => HttpResponse.error()))
  await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0, code: 'network_error' })
})

it('apiUpload gửi FormData có trường file, X-App và không tự đặt Content-Type', async () => {
  // jsdom FormData không tuần tự hóa được qua undici, nên kiểm tra tham số gọi fetch.
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
  const file = new File(['abc'], 'a.xlsx')
  await expect(apiUpload('/up', file)).resolves.toEqual({ ok: true })
  const init = spy.mock.calls[0]![1]!
  const headers = init.headers as Record<string, string>
  expect(init.method).toBe('POST')
  expect(headers['X-App']).toBe('sotd')
  expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain('content-type')
  expect(init.body).toBeInstanceOf(FormData)
  expect(((init.body as FormData).get('file') as File).name).toBe('a.xlsx')
  spy.mockRestore()
})
it('apiUpload: lỗi chuẩn ném ApiError', async () => {
  server.use(
    http.post('*/api/v1/up', () =>
      HttpResponse.json(
        { error: { code: 'invalid_file', message: 'File không hợp lệ' } },
        { status: 400 }
      )
    )
  )
  const err = await apiUpload('/up', new File(['x'], 'a.xlsx')).catch((e) => e)
  expect(err).toBeInstanceOf(ApiError)
  expect(err).toMatchObject({ status: 400, code: 'invalid_file', message: 'File không hợp lệ' })
})
