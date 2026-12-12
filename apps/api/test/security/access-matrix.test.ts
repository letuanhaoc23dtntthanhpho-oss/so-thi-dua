import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { LightMyRequestResponse } from 'fastify'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { ACCESS, type Access } from './access-table'
import {
  ACTOR_KEYS,
  STATE_KEYS,
  createSecurityFixture,
  fillPath,
  sampleBody,
  sampleQuery,
  type ActorKey,
  type SecurityFixture
} from './fixtures'

export { ACCESS }

type Call = { method: string; url: string; template: string; key: string }

/** Mã lỗi `403` thuộc lớp xác thực/phân quyền (khác lỗi nghiệp vụ như `edit_window_expired`). */
const AUTH_CODES = new Set([
  'unauthenticated',
  'forbidden',
  'student_not_in_scope',
  'account_inactive',
  'email_unverified',
  'account_locked',
  'class_deleted'
])

function codeOf(res: LightMyRequestResponse): string | undefined {
  try {
    return (res.json() as { error?: { code?: string } }).error?.code
  } catch {
    return undefined
  }
}

const isAuthFailure = (res: LightMyRequestResponse): boolean =>
  res.statusCode === 401 || (res.statusCode === 403 && AUTH_CODES.has(codeOf(res) ?? ''))

const label = (res: LightMyRequestResponse): string => `${res.statusCode} ${codeOf(res) ?? ''}`

describe('access matrix over every registered route', () => {
  let app: FastifyInstance
  let prisma: Awaited<ReturnType<typeof createTestApp>>['prisma']
  let storage: Awaited<ReturnType<typeof createTestApp>>['storage']
  let fx: SecurityFixture
  let routes: Array<{ method: string; url: string }>

  beforeAll(async () => {
    const t = await createTestApp()
    app = t.app
    prisma = t.prisma
    storage = t.storage
    await resetDb(prisma)
    fx = await createSecurityFixture(app, prisma)
    const seen = new Set<string>()
    routes = app.routeTable.filter((r) => {
      if (r.url.startsWith('/api/v1/_t') || r.method === 'HEAD' || r.method === 'OPTIONS') {
        return false
      }
      const k = `${r.method} ${r.url}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  })
  afterAll(() => app.close())

  /** GET trước, DELETE sau cùng để các đích dùng chung còn nguyên khi kiểm các route khác. */
  const order = (m: string): number => (m === 'GET' ? 0 : m === 'DELETE' ? 2 : 1)

  const callFor = (r: { method: string; url: string }): Call => {
    const key = `${r.method} ${r.url}`
    const path = fillPath(r.method, r.url, fx.ids).replace(/^\/api\/v1/, '')
    return { method: r.method, url: path + sampleQuery(r.method, r.url), template: r.url, key }
  }

  const send = (
    who: { api: SecurityFixture['anon'] },
    c: Call
  ): Promise<LightMyRequestResponse> => {
    const body = sampleBody(c.method, c.template, fx.ids)
    switch (c.method) {
      case 'GET':
        return who.api.get(c.url)
      case 'POST':
        return who.api.post(c.url, body)
      case 'PUT':
        return who.api.put(c.url, body)
      case 'PATCH':
        return who.api.patch(c.url, body)
      default:
        return who.api.delete(c.url, body)
    }
  }

  it('mọi route có trong bảng ACCESS và ngược lại', () => {
    const actual = routes.map((r) => `${r.method} ${r.url}`).sort()
    const declared = Object.keys(ACCESS).sort()
    const missing = actual.filter((k) => !(k in ACCESS))
    const extra = declared.filter((k) => !actual.includes(k))
    expect({ missing, extra }).toEqual({ missing: [], extra: [] })
    expect(actual.length).toBeGreaterThan(100)
  })

  it('người chưa đăng nhập: 401 ở mọi route cần đăng nhập', async () => {
    const bad: string[] = []
    for (const r of routes) {
      const access = ACCESS[`${r.method} ${r.url}`]
      if (access === 'public' || access === 'signed') continue
      const res = await send({ api: fx.anon }, callFor(r))
      if (res.statusCode !== 401 || codeOf(res) !== 'unauthenticated') {
        bad.push(`${r.method} ${r.url} -> ${label(res)}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('route công khai không đòi đăng nhập', async () => {
    const bad: string[] = []
    for (const r of routes) {
      if (ACCESS[`${r.method} ${r.url}`] !== 'public') continue
      const res = await send({ api: fx.anon }, callFor(r))
      // 401 `invalid_credentials` của đăng nhập sai là bình thường; chỉ cấm đòi phiên.
      if (codeOf(res) === 'unauthenticated' || (res.statusCode === 403 && isAuthFailure(res))) {
        bad.push(`${r.method} ${r.url} -> ${label(res)}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('/files/* chỉ mở bằng chữ ký hợp lệ', async () => {
    await storage.put(
      'security/matrix.jpg',
      new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]),
      'image/jpeg'
    )
    const signed = storage.signGetUrl('security/matrix.jpg')
    const ok = await app.inject({
      method: 'GET',
      url: signed.startsWith('/') ? signed : `/api/v1/files/${signed}`
    })
    expect(ok.statusCode).toBe(200)
    const noSig = await app.inject({ method: 'GET', url: '/api/v1/files/security/matrix.jpg' })
    expect([noSig.statusCode, codeOf(noSig)]).toEqual([403, 'invalid_signature'])
    const tampered = await app.inject({
      method: 'GET',
      url: (signed.startsWith('/') ? signed : `/api/v1/files/${signed}`).replace(
        'matrix.jpg',
        'other.jpg'
      )
    })
    expect(tampered.statusCode).not.toBe(200)
  })

  it('vai trò/trạng thái không được phép bị 403 (mảng vai trò)', async () => {
    const bad: string[] = []
    for (const r of [...routes].sort((a, b) => order(a.method) - order(b.method))) {
      const access: Access | undefined = ACCESS[`${r.method} ${r.url}`]
      if (!Array.isArray(access)) continue
      const c = callFor(r)
      for (const k of ACTOR_KEYS) {
        if (access.includes(k)) continue
        const res = await send(fx.actors[k], c)
        if (res.statusCode !== 403 || !AUTH_CODES.has(codeOf(res) ?? '')) {
          bad.push(`${k} ${r.method} ${r.url} -> ${label(res)}`)
        }
      }
      for (const s of STATE_KEYS) {
        const res = await send(fx.states[s], c)
        if (res.statusCode !== 403 || !AUTH_CODES.has(codeOf(res) ?? '')) {
          bad.push(`state:${s} ${r.method} ${r.url} -> ${label(res)}`)
        }
      }
    }
    expect(bad).toEqual([])
  }, 120_000)

  it('vai trò được phép không bị chặn bởi lớp xác thực', async () => {
    const bad: string[] = []
    // Các route làm hết phiên/đổi mật khẩu dùng actor mới tạo.
    const disposable = new Set([
      'DELETE /api/v1/account',
      'POST /api/v1/account/password',
      'POST /api/v1/auth/logout'
    ])
    for (const r of [...routes].sort((a, b) => order(a.method) - order(b.method))) {
      const key = `${r.method} ${r.url}`
      const access: Access | undefined = ACCESS[key]
      if (!Array.isArray(access)) continue
      const c = callFor(r)
      for (const k of access as ActorKey[]) {
        const who = disposable.has(key)
          ? await createActor(app, prisma, {
              role: fx.actors[k].user.role,
              classId: fx.actors[k].user.classId
            })
          : fx.actors[k]
        const res = await send(who, c)
        if (isAuthFailure(res)) bad.push(`${k} ${key} -> ${label(res)}`)
      }
    }
    expect(bad).toEqual([])
  }, 120_000)

  it("route 'auth' / 'verified' / 'unverified': đúng theo trạng thái tài khoản", async () => {
    const bad: string[] = []
    const expectOk = (res: LightMyRequestResponse, who: string, key: string): void => {
      if (isAuthFailure(res)) bad.push(`${who} ${key} nên qua -> ${label(res)}`)
    }
    const expectCode = (res: LightMyRequestResponse, who: string, key: string, code: string) => {
      if (res.statusCode < 400 || codeOf(res) !== code) {
        bad.push(`${who} ${key} nên là ${code} -> ${label(res)}`)
      }
    }
    for (const r of routes) {
      const key = `${r.method} ${r.url}`
      const access = ACCESS[key]
      if (access !== 'auth' && access !== 'verified' && access !== 'unverified') continue
      const c = callFor(r)
      if (access === 'unverified') {
        expectOk(await send(fx.states.unverified, c), 'unverified', key)
        for (const k of ['student', 'admin', 'guard'] as const) {
          expectCode(await send(fx.actors[k], c), k, key, 'already_verified')
        }
        expectCode(await send(fx.states.locked, c), 'locked', key, 'account_locked')
        continue
      }
      for (const k of ACTOR_KEYS) expectOk(await send(fx.actors[k], c), k, key)
      expectCode(await send(fx.states.locked, c), 'locked', key, 'account_locked')
      if (access === 'auth') {
        for (const s of ['unverified', 'pending', 'rejected'] as const) {
          expectOk(await send(fx.states[s], c), s, key)
        }
      } else {
        expectCode(await send(fx.states.unverified, c), 'unverified', key, 'email_unverified')
        expectCode(await send(fx.states.deleted, c), 'deleted', key, 'account_inactive')
        for (const s of ['pending', 'rejected'] as const) {
          expectOk(await send(fx.states[s], c), s, key) // D-54
        }
      }
    }
    expect(bad).toEqual([])
  })

  describe('ca bắt buộc theo spec', () => {
    const status = async (k: ActorKey, method: 'get' | 'post', url: string, body?: unknown) =>
      (await fx.actors[k].api[method](url, body)).statusCode

    it('Bảo vệ chỉ chạm các route cổng, tài khoản, push và công khai', async () => {
      const allowed: string[] = []
      for (const r of routes) {
        const access = ACCESS[`${r.method} ${r.url}`]
        if (Array.isArray(access) && access.includes('guard')) allowed.push(`${r.method} ${r.url}`)
      }
      const P = '/api/v1'
      expect(allowed.sort()).toEqual(
        [
          `DELETE ${P}/account`,
          `GET ${P}/leave-requests/gate`,
          `GET ${P}/leave-requests/students`,
          `POST ${P}/account/password`,
          `POST ${P}/leave-requests/:id/out`,
          `POST ${P}/leave-requests/:id/return`,
          `POST ${P}/leave-requests/:id/undo`,
          `POST ${P}/leave-requests/ad-hoc`,
          `GET ${P}/classes`
        ].sort()
      )
      expect(await status('guard', 'get', '/classes/' + fx.ids.classA + '/students')).toBe(403)
    })

    it('GV không chủ nhiệm: 403 ở mọi /leave-requests*', async () => {
      for (const r of routes) {
        if (!r.url.startsWith('/api/v1/leave-requests')) continue
        for (const k of ['teacher', 'discipline'] as const) {
          const res = await send(fx.actors[k], callFor(r))
          expect(`${k} ${r.method} ${r.url} ${res.statusCode}`).toBe(
            `${k} ${r.method} ${r.url} 403`
          )
        }
      }
    })

    it('Lịch: chỉ Quản lý sửa Lịch và xem danh sách GV', async () => {
      const put = `/timetable/classes/${fx.ids.classA}`
      for (const k of ACTOR_KEYS) {
        const adminLike = k === 'admin' || k === 'principal' || k === 'vice'
        const ver = (await fx.actors.admin.api.get(`/timetable?classId=${fx.ids.classA}`)).json()
          .version
        const a = (
          await fx.actors[k].api.put(put, { week: '2026-12-07', baseVersion: ver, slots: [] })
        ).statusCode
        const b = (await fx.actors[k].api.get('/timetable/teachers')).statusCode
        if (adminLike) {
          expect([k, a, b]).toEqual([k, 200, 200])
        } else {
          expect([k, a, b]).toEqual([k, 403, 403])
        }
      }
    })

    it('GET /leave-requests: view=all chỉ Quản lý, view=class chỉ GVCN/Quản lý', async () => {
      for (const k of ACTOR_KEYS) {
        const all = (await fx.actors[k].api.get('/leave-requests?view=all')).statusCode
        const cls = (await fx.actors[k].api.get('/leave-requests?view=class')).statusCode
        const admin = k === 'admin' || k === 'principal' || k === 'vice'
        expect([k, all]).toEqual([k, admin ? 200 : 403])
        expect([k, cls]).toEqual([k, admin || k === 'homeroom' ? 200 : 403])
      }
    })

    it('Thông báo: cả trường chỉ Quản lý; mọi GV đăng cho một lớp bất kỳ; HS/Bảo vệ không đăng (Q1, D-64)', async () => {
      const post = async (k: ActorKey, classId: string | null) =>
        (await fx.actors[k].api.post('/announcements', { title: 'T', body: 'B', classId }))
          .statusCode
      expect(await post('homeroom', fx.ids.classB!)).toBe(201)
      expect(await post('teacher', fx.ids.classA!)).toBe(201)
      expect(await post('homeroom', null)).toBe(403)
      expect(await post('admin', null)).toBe(201)
      for (const k of ['student', 'monitor', 'redFlag', 'guard'] as const) {
        expect([k, await post(k, fx.ids.classA!)]).toEqual([k, 403])
      }
      // GV không sửa/xóa thông báo của người khác (tác giả hoặc Quản lý).
      const own = await fx.actors.teacher.api.post('/announcements', {
        title: 'Của tôi',
        body: 'B',
        classId: fx.ids.classA
      })
      const id = (own.json() as { id: string }).id
      expect(
        (await fx.actors.homeroom.api.patch(`/announcements/${id}`, { title: 'X' })).statusCode
      ).toBe(403)
      expect((await fx.actors.homeroom.api.delete(`/announcements/${id}`)).statusCode).toBe(403)
      expect(
        (await fx.actors.teacher.api.patch(`/announcements/${id}`, { title: 'Y' })).statusCode
      ).toBe(200)
    })

    it('GVCN không duyệt đơn / tài khoản của lớp khác', async () => {
      const otherLeave = await prisma.leaveRequest.findFirstOrThrow({
        where: { studentId: fx.ids.otherStudent }
      })
      const other = await prisma.user.create({
        data: {
          email: 'lop-b-pending@test.vn',
          fullName: 'HS B',
          passwordHash: 'x',
          role: 'STUDENT',
          status: 'PENDING',
          emailVerifiedAt: new Date(),
          classId: fx.ids.classB
        }
      })
      const hr = fx.actors.homeroom.api
      expect((await hr.post(`/approvals/users/${other.id}/approve`, {})).statusCode).toBe(403)
      const classB = await prisma.leaveRequest.create({
        data: {
          studentId: fx.ids.otherClassStudent!,
          classId: fx.ids.classB!,
          reason: 'x',
          plannedOutAt: otherLeave.plannedOutAt,
          plannedReturnAt: otherLeave.plannedReturnAt,
          createdByName: 'x'
        }
      })
      expect((await hr.post(`/leave-requests/${classB.id}/approve`, {})).statusCode).toBe(403)
      expect((await hr.get(`/leave-requests/${classB.id}`)).statusCode).toBe(403)
    })
  })
})
