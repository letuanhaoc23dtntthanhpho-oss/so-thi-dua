import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance, LightMyRequestResponse } from 'fastify'
import { createTestApp } from '../helpers/app'
import { signupTicket } from '../helpers/auth'
import { resetDb } from '../helpers/db'
import { sampleProfile } from '../helpers/factories'
import { ACCESS } from './access-table'
import {
  ACTOR_KEYS,
  createSecurityFixture,
  fillPath,
  sampleQuery,
  SENTINELS,
  type ActorKey,
  type SecurityFixture
} from './fixtures'

/** Khóa không bao giờ xuất hiện trong phản hồi cho bất kỳ ai. */
const NEVER_KEYS = new Set([
  'passwordHash',
  'codeHash',
  'googleSub',
  'ticketHash',
  'reauthAt',
  'tokenHash',
  'p256dh',
  'otp',
  'otpCode',
  'secret',
  'sessionToken'
])
const HASH_VALUE = /\$argon2|\$2[aby]\$|^[a-f0-9]{64}$/

/** GET trả tệp hoặc không phải JSON — bỏ qua. */
const SKIP_GET = (url: string): boolean =>
  url.startsWith('/api/v1/files/') ||
  url === '/api/v1/reports/weekly/export' ||
  /^\/api\/v1\/import\/[^/]+\/template$/.test(url)

type Hit = { path: string; key?: string; value?: unknown }

function walk(node: unknown, path: string, visit: (h: Hit) => void): void {
  if (Array.isArray(node)) {
    node.forEach((x, i) => walk(x, `${path}[${i}]`, visit))
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      visit({ path: `${path}.${k}`, key: k, value: v })
      walk(v, `${path}.${k}`, visit)
    }
  } else {
    visit({ path, value: node })
  }
}

describe('quét dữ liệu nhạy cảm trong phản hồi API', () => {
  let app: FastifyInstance
  let fx: SecurityFixture
  let mailer: Awaited<ReturnType<typeof createTestApp>>['mailer']

  beforeAll(async () => {
    const t = await createTestApp()
    app = t.app
    mailer = t.mailer
    await resetDb(t.prisma)
    fx = await createSecurityFixture(app, t.prisma)
  })
  afterAll(() => app.close())

  const bodyOf = (res: LightMyRequestResponse): unknown => {
    try {
      return res.json()
    } catch {
      return undefined
    }
  }

  it('mọi GET JSON × mọi vai trò được phép: không lộ hash/mã/bí mật và đúng phạm vi người xem', async () => {
    const problems: string[] = []
    let scanned = 0
    const gets = Object.keys(ACCESS)
      .filter((k) => k.startsWith('GET '))
      .map((k) => k.slice(4))
      .filter((u) => !SKIP_GET(u))
    for (const url of gets) {
      const access = ACCESS[`GET ${url}`]!
      const who: ActorKey[] = Array.isArray(access)
        ? access
        : access === 'auth' || access === 'verified'
          ? ACTOR_KEYS
          : []
      const path = fillPath('GET', url, fx.ids).replace(/^\/api\/v1/, '') + sampleQuery('GET', url)
      for (const k of who) {
        const res = await fx.actors[k].api.get(path)
        if (res.statusCode >= 400) continue
        const body = bodyOf(res)
        if (body === undefined) continue
        scanned += 1
        const text = JSON.stringify(body)
        const tag = `${k} GET ${url}`
        const email = fx.actors[k].user.email
        // D-53: HS không thấy tên người chấm/xử lý ở Kết quả. Cờ đỏ là người chấm nên màn Lịch sử chấm của họ giữ tên.
        const isStudent =
          k === 'student' ||
          k === 'monitor' ||
          (k === 'redFlag' && url.startsWith('/api/v1/discipline/scores'))
        walk(body, '$', (h) => {
          if (h.key && NEVER_KEYS.has(h.key)) problems.push(`${tag}: khóa ${h.path}`)
          if (
            typeof h.value === 'string' &&
            HASH_VALUE.test(h.value) &&
            !/(Id|id|Key)$/.test(h.path)
          ) {
            problems.push(`${tag}: giá trị giống hash tại ${h.path}`)
          }
          // Email người khác: chỉ Quản lý, GVCN (duyệt tài khoản lớp mình) và GV nề nếp (tìm HS để đặt Cờ đỏ, D-81) được thấy.
          const mayViewEmails =
            k === 'discipline' ||
            k === 'admin' ||
            k === 'principal' ||
            k === 'vice' ||
            k === 'homeroom'
          if (
            h.key === 'email' &&
            typeof h.value === 'string' &&
            h.value !== email &&
            !mayViewEmails
          ) {
            problems.push(`${tag}: email người khác tại ${h.path}`)
          }
          if (
            k === 'guard' &&
            (h.key === 'reason' || h.key === 'decisionNote') &&
            h.value !== null
          ) {
            problems.push(`${tag}: Bảo vệ thấy ${h.path}`)
          }
          if (
            isStudent &&
            (h.key === 'scorerName' || h.key === 'resolvedByName') &&
            h.value !== null
          ) {
            problems.push(`${tag}: HS thấy tên người chấm/xử lý tại ${h.path}`)
          }
        })
        if (k === 'guard') {
          for (const s of [SENTINELS.leaveReason, SENTINELS.decisionNote]) {
            if (text.includes(s)) problems.push(`${tag}: Bảo vệ thấy nội dung riêng tư "${s}"`)
          }
        }
        // Hồ sơ HS (CCCD, SĐT phụ huynh) không xuất hiện ở bất kỳ GET nào khác ngoài route hồ sơ riêng.
        for (const s of [SENTINELS.nationalId, SENTINELS.parentPhone]) {
          if (text.includes(s)) problems.push(`${tag}: lộ hồ sơ học sinh "${s}"`)
        }
        if (isStudent) {
          for (const s of [SENTINELS.scorerName, SENTINELS.resolverName]) {
            if (text.includes(s)) problems.push(`${tag}: HS thấy tên "${s}"`)
          }
        }
        if (
          k !== 'admin' &&
          k !== 'principal' &&
          k !== 'vice' &&
          k !== 'homeroom' &&
          k !== 'discipline'
        ) {
          if (text.includes(SENTINELS.otherEmail)) problems.push(`${tag}: lộ email người khác`)
        }
      }
    }
    expect(scanned).toBeGreaterThan(40)
    expect(problems).toEqual([])
  })

  it('Bảo vệ ở màn cổng: có tên HS/lớp/giờ nhưng không có lý do, ghi chú duyệt, email', async () => {
    const res = await fx.actors.guard.api.get('/leave-requests/gate')
    expect(res.statusCode).toBe(200)
    const text = res.body
    expect(text).not.toContain(SENTINELS.leaveReason)
    expect(text).not.toContain(SENTINELS.decisionNote)
    expect(text).not.toContain('"email"')
    for (const row of [...res.json().outside, ...res.json().today] as Array<
      Record<string, unknown>
    >) {
      expect(row.reason ?? null).toBeNull()
      expect(row.decisionNote ?? null).toBeNull()
    }
  })

  it('HS không thấy email người khác ở danh sách lớp / tìm HS', async () => {
    for (const k of ['student', 'monitor'] as const) {
      const list = await fx.actors[k].api.get('/leave-requests/students')
      expect(list.body).not.toContain(SENTINELS.otherEmail)
      const classes = await fx.actors[k].api.get('/classes')
      expect(classes.body).not.toContain(SENTINELS.otherEmail)
    }
  })

  it('đăng ký/đăng nhập/quên mật khẩu không trả mã OTP, token phiên hay hash trong body', async () => {
    const email = 'sensitive-scan@test.vn'
    const ticket = await signupTicket(app, email)
    const code = mailer.lastCodeFor(email)
    expect(code).toMatch(/^\d{6}$/)
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-app': 'sotd', cookie: ticket },
      payload: {
        fullName: 'Quét Nhạy Cảm',
        role: 'STUDENT',
        classId: fx.ids.classA,
        password: 'matkhau123',
        acceptPrivacy: true,
        profile: sampleProfile()
      }
    })
    expect(reg.statusCode).toBe(201)
    const sid = reg.cookies.find((c) => c.name === 'sid')!.value
    const responses: LightMyRequestResponse[] = [reg]
    responses.push(
      await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { 'x-app': 'sotd', cookie: `sid=${sid}` }
      }),
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/signup/send-code',
        headers: { 'x-app': 'sotd' },
        payload: { email }
      }),
      await fx.anon.post('/auth/password/forgot', { email }),
      await fx.anon.post('/auth/login', { email, password: 'matkhau123' }),
      await fx.anon.post('/auth/login', { email, password: 'sai-mat-khau' })
    )
    const code2 = mailer.lastCodeFor(email)!
    for (const r of responses) {
      for (const secret of [code, code2, sid]) {
        expect(r.body).not.toContain(secret!)
      }
      const body = bodyOf(r)
      walk(body, '$', (h) => {
        expect(h.key && NEVER_KEYS.has(h.key)).toBeFalsy()
      })
    }
    // `sid` chỉ nằm trong Set-Cookie.
    // Ngoài `sid`, chỉ có lệnh xóa cookie vé (giá trị rỗng).
    expect(reg.cookies.map((c) => c.name).sort()).toEqual(['sid', 'sotd_signup'])
    expect(reg.cookies.find((c) => c.name === 'sotd_signup')!.value).toBe('')
  })

  it('đặt lại mật khẩu tạm của Quản lý: chỉ trả mật khẩu tạm một lần, không trả hash', async () => {
    const res = await fx.actors.admin.api.post(`/admin/users/${fx.ids.victim}/reset-password`)
    expect(res.statusCode).toBe(200)
    const body = res.json() as Record<string, unknown>
    expect(Object.keys(body)).toEqual(['temporaryPassword'])
    const after = await fx.actors.admin.api.get('/admin/users')
    expect(after.body).not.toContain(body.temporaryPassword as string)
  })
})
