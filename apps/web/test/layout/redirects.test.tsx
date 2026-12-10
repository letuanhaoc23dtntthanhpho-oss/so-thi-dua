import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const cases: [string, string][] = [
  ['/ket-qua?tuan=2026-11-30&lop=abc', '/ne-nep/tong-ket/chi-tiet?tuan=2026-11-30&lop=abc'],
  ['/bao-cao?tuan=2026-11-30', '/ne-nep/tong-ket/xep-hang?tuan=2026-11-30'],
  ['/xem-lai?id=X', '/ne-nep/xem-lai?id=X'],
  ['/cham-diem', '/ne-nep/cham-diem'],
  ['/cham-diem/lich-su', '/ne-nep/cham-diem/lich-su'],
  ['/quan-ly/tieu-chi', '/ne-nep/noi-dung'],
  ['/ne-nep/tieu-chi', '/ne-nep/noi-dung'],
  ['/ne-nep/phong-khu-vuc', '/ne-nep/noi-dung'],
  ['/quan-ly/co-do', '/ne-nep/nhan-su/co-do'],
  ['/quan-ly/ne-nep', '/ne-nep/nhan-su/gv-ne-nep']
]

it.each(cases)('chuyển %s -> %s', async (from, to) => {
  setViewport(1440)
  server.use(http.get('*/api/v1/*', () => HttpResponse.json({})))
  const { router } = renderWithProviders(<div />, {
    me: makeMe({
      user:
        from.includes('cham-diem') || from.includes('xem-lai')
          ? { role: 'TEACHER', isDisciplineTeacher: true }
          : { role: 'ADMIN' }
    }),
    route: '/__x__'
  })
  await router.navigate(from)
  await waitFor(() =>
    expect(router.state.location.pathname + router.state.location.search).toBe(to)
  )
  void screen
})
