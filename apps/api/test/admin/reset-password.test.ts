import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TEMP_PASSWORD_ALPHABET } from '../../src/lib/password'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createClass } from '../helpers/factories'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'

describe('admin đặt mật khẩu tạm', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  it('ADMIN đặt cho HS: 10 ký tự đúng bảng chữ, hủy phiên cũ, đăng nhập được bằng mật khẩu tạm', async () => {
    const cls = await createClass(prisma, '10A1')
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const hs = await createActor(app, prisma, { role: 'STUDENT', classId: cls.id })
    const r = await ad.api.post(`/admin/users/${hs.user.id}/reset-password`)
    expect(r.statusCode).toBe(200)
    const { temporaryPassword } = r.json()
    expect(temporaryPassword).toHaveLength(10)
    for (const ch of temporaryPassword) expect(TEMP_PASSWORD_ALPHABET).toContain(ch)
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: hs.cookie }
    })
    expect(me.statusCode).toBe(401)
    await loginAs(app, hs.user.email, temporaryPassword)
    await expect(loginAs(app, hs.user.email, 'matkhau123')).rejects.toThrow()
    // mật khẩu không xuất hiện ở bất kỳ DTO nào khác; mỗi lần sinh khác nhau
    const r2 = await ad.api.post(`/admin/users/${hs.user.id}/reset-password`)
    expect(r2.json().temporaryPassword).not.toBe(temporaryPassword)
  })

  it('PRINCIPAL không đặt được cho ADMIN; ADMIN đặt được', async () => {
    const hp = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const ad2 = await createActor(app, prisma, { role: 'ADMIN' })
    const r = await hp.api.post(`/admin/users/${ad.user.id}/reset-password`)
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('forbidden')
    expect((await ad2.api.post(`/admin/users/${ad.user.id}/reset-password`)).statusCode).toBe(200)
  })

  it('tự đặt cho mình ⇒ cannot_modify_self; GVCN ⇒ forbidden; đã xóa ⇒ target_deleted; lạ ⇒ not_found', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const gv = await createActor(app, prisma, { role: 'TEACHER' })
    const gone = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.user.update({ where: { id: gone.user.id }, data: { deletedAt: new Date() } })
    const self = await ad.api.post(`/admin/users/${ad.user.id}/reset-password`)
    expect([self.statusCode, self.json().error.code]).toEqual([400, 'cannot_modify_self'])
    const f = await gv.api.post(`/admin/users/${ad.user.id}/reset-password`)
    expect([f.statusCode, f.json().error.code]).toEqual([403, 'forbidden'])
    const d = await ad.api.post(`/admin/users/${gone.user.id}/reset-password`)
    expect([d.statusCode, d.json().error.code]).toEqual([409, 'target_deleted'])
    const n = await ad.api.post('/admin/users/00000000-0000-4000-8000-000000000000/reset-password')
    expect([n.statusCode, n.json().error.code]).toEqual([404, 'not_found'])
  })
})
