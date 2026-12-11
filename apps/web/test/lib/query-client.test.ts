import { expect, it, vi } from 'vitest'
import { createQueryClient, shouldRetry } from '../../src/lib/query-client'
import { ME_KEY } from '../../src/api/auth'
import { ApiError } from '../../src/lib/errors'

it('shouldRetry: không thử lại 4xx, thử lại tối đa 2 lần lỗi khác', () => {
  expect(shouldRetry(0, new ApiError(404, 'not_found', 'x'))).toBe(false)
  expect(shouldRetry(0, new ApiError(500, 'internal_error', 'x'))).toBe(true)
  expect(shouldRetry(2, new ApiError(500, 'internal_error', 'x'))).toBe(false)
  expect(shouldRetry(1, new ApiError(0, 'network_error', 'x'))).toBe(true)
  expect(shouldRetry(0, new Error('x'))).toBe(true)
})

it('gọi onAuthLost khi query mất phiên', async () => {
  const spy = vi.fn()
  const qc = createQueryClient(spy)
  await expect(
    qc.fetchQuery({
      queryKey: ['a'],
      queryFn: () => Promise.reject(new ApiError(401, 'unauthenticated', 'x')),
      retry: false
    })
  ).rejects.toBeInstanceOf(ApiError)
  expect(spy).toHaveBeenCalledTimes(1)
})

it('gọi onAuthLost với account_locked', async () => {
  const spy = vi.fn()
  const qc = createQueryClient(spy)
  await qc
    .fetchQuery({
      queryKey: ['b'],
      queryFn: () => Promise.reject(new ApiError(403, 'account_locked', 'x')),
      retry: false
    })
    .catch(() => undefined)
  expect(spy).toHaveBeenCalledTimes(1)
})

it('không gọi onAuthLost với invalid_credentials', async () => {
  const spy = vi.fn()
  const qc = createQueryClient(spy)
  await qc
    .fetchQuery({
      queryKey: ['c'],
      queryFn: () => Promise.reject(new ApiError(401, 'invalid_credentials', 'x')),
      retry: false
    })
    .catch(() => undefined)
  expect(spy).not.toHaveBeenCalled()
})

it('gọi onAuthLost khi mutation class_deleted', async () => {
  const spy = vi.fn()
  const qc = createQueryClient(spy)
  await qc
    .getMutationCache()
    .build(qc, { mutationFn: () => Promise.reject(new ApiError(403, 'class_deleted', 'x')) })
    .execute(undefined)
    .catch(() => undefined)
  expect(spy).toHaveBeenCalledTimes(1)
})
it('account_inactive làm mới me thay vì onAuthLost', async () => {
  const spy = vi.fn()
  const qc = createQueryClient(spy)
  qc.setQueryData(ME_KEY, { user: {} })
  const inv = vi.spyOn(qc, 'invalidateQueries')
  await qc
    .fetchQuery({
      queryKey: ['b'],
      queryFn: () => Promise.reject(new ApiError(403, 'account_inactive', 'x')),
      retry: false
    })
    .catch(() => undefined)
  expect(spy).not.toHaveBeenCalled()
  expect(inv).toHaveBeenCalledWith({ queryKey: ME_KEY })
})
it('mutation không tạm dừng khi mất mạng (Q3, không xếp hàng ghi)', () => {
  const qc = createQueryClient(() => undefined)
  expect(qc.getDefaultOptions().mutations?.networkMode).toBe('always')
})

it('forbidden làm mới me (quyền có thể đã đổi) thay vì onAuthLost', async () => {
  const spy = vi.fn()
  const qc = createQueryClient(spy)
  qc.setQueryData(ME_KEY, { user: {} })
  const inv = vi.spyOn(qc, 'invalidateQueries')
  await qc
    .getMutationCache()
    .build(qc, { mutationFn: () => Promise.reject(new ApiError(403, 'forbidden', 'x')) })
    .execute(undefined)
    .catch(() => undefined)
  expect(spy).not.toHaveBeenCalled()
  expect(inv).toHaveBeenCalledWith({ queryKey: ME_KEY })
})
