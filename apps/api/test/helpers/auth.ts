import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { RegisterInput } from '@sotd/shared'
import { prismaOf } from './app'
import { DEFAULT_PASSWORD, sampleProfile } from './factories'

const H = { 'x-app': 'sotd' }

function sidCookie(res: { cookies: Array<{ name: string; value: string }> }): string {
  const sid = res.cookies.find((c) => c.name === 'sid')
  if (!sid) throw new Error('Không có cookie sid trong phản hồi')
  return `sid=${sid.value}`
}

/** Đăng ký tài khoản mới (HS tự có lớp nếu thiếu `classId`); trả header cookie của phiên vừa tạo. */
export async function registerAndLogin(
  app: FastifyInstance,
  input: Partial<RegisterInput> = {}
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
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: H,
    payload: {
      fullName: 'Người Dùng Thử',
      role,
      classId,
      email: `r-${randomUUID()}@test.vn`,
      password: DEFAULT_PASSWORD,
      acceptPrivacy: true,
      ...(role === 'STUDENT' ? { profile: sampleProfile() } : {}),
      ...input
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
