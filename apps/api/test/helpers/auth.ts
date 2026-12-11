import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { RegisterInput } from '@sotd/shared'
import { mailerOf, prismaOf } from './app'
import { DEFAULT_PASSWORD, sampleProfile } from './factories'

const H = { 'x-app': 'sotd' }

function sidCookie(res: { cookies: Array<{ name: string; value: string }> }): string {
  const sid = res.cookies.find((c) => c.name === 'sid')
  if (!sid) throw new Error('Không có cookie sid trong phản hồi')
  return `sid=${sid.value}`
}

/** send-code → đọc mã từ FakeMailer → verify-code; trả header cookie vé (`sotd_signup=...`). */
export async function signupTicket(app: FastifyInstance, email: string): Promise<string> {
  const send = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup/send-code',
    headers: H,
    payload: { email }
  })
  if (send.statusCode !== 204)
    throw new Error(`signupTicket: send-code thất bại: ${send.statusCode} ${send.body}`)
  const code = mailerOf(app).lastCodeFor(email.trim().toLowerCase())
  if (!code) throw new Error('signupTicket: không có mã trong thư')
  const verify = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup/verify-code',
    headers: H,
    payload: { email, code }
  })
  if (verify.statusCode !== 200)
    throw new Error(`signupTicket: verify-code thất bại: ${verify.statusCode} ${verify.body}`)
  const t = verify.cookies.find((c) => c.name === 'sotd_signup')
  if (!t) throw new Error('signupTicket: không có cookie sotd_signup')
  return `sotd_signup=${t.value}`
}

/** Đăng ký tài khoản mới (HS tự có lớp nếu thiếu `classId`); trả header cookie của phiên vừa tạo. */
export async function registerAndLogin(
  app: FastifyInstance,
  input: Partial<RegisterInput> & { email?: string } = {}
): Promise<string> {
  const role = input.role ?? 'STUDENT'
  let classId = input.classId
  if (role === 'STUDENT' && !classId) {
    const prisma = prismaOf(app)
    const cls =
      (await prisma.class.findFirst({ where: { name: 'TEST-LOP', deletedAt: null } })) ??
      (await prisma.class.create({ data: { name: 'TEST-LOP' } }))
    classId = cls.id
  }
  const { email = `r-${randomUUID()}@test.vn`, ...rest } = input
  const ticket = await signupTicket(app, email)
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { ...H, cookie: ticket },
    payload: {
      fullName: 'Người Dùng Thử',
      role,
      classId,
      password: DEFAULT_PASSWORD,
      acceptPrivacy: true,
      ...(role === 'STUDENT' ? { profile: sampleProfile() } : {}),
      ...rest
    }
  })
  if (res.statusCode !== 201)
    throw new Error(`registerAndLogin thất bại: ${res.statusCode} ${res.body}`)
  return sidCookie(res)
}

/** Đăng nhập; trả header cookie (`sid=...`). */
export async function loginAs(
  app: FastifyInstance,
  email: string,
  password: string
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: H,
    payload: { email, password }
  })
  if (res.statusCode !== 200) throw new Error(`loginAs thất bại: ${res.statusCode} ${res.body}`)
  return sidCookie(res)
}
