import type { FastifyInstance } from 'fastify'
import { COMMON_CRITERIA } from '@sotd/shared'
import type { PrismaClient } from '../../src/lib/prisma'
import { createActor, type TestApi } from '../helpers/http'
import { createPushSubscription } from '../helpers/factories'
import type { FakePush } from '../../src/lib/push'

export const MONTH = '2026-11'
/** 01/12/2026 10:00 giờ VN: còn trước hạn nộp (00:00 02/12). */
export const NOW = '2026-12-01T03:00:00Z'

type Actor = Awaited<ReturnType<typeof createActor>>
export type World = Awaited<ReturnType<typeof buildWorld>>

export async function buildWorld(app: FastifyInstance, prisma: PrismaClient) {
  const t1 = await prisma.department.create({ data: { name: 'Tự nhiên 1', sortOrder: 1 } })
  const t2 = await prisma.department.create({ data: { name: 'Tự nhiên 2', sortOrder: 2 } })
  const mkPos = (key: string, name: string, formula: 'STAFF' | 'MANAGER') =>
    prisma.jobPosition.create({ data: { key, name, formula, quotaGroup: name } })
  const posGv = await mkPos('giao-vien', 'Giáo viên', 'STAFF')
  const posPht = await mkPos('pho-hieu-truong', 'Phó hiệu trưởng', 'MANAGER')
  const posHt = await mkPos('hieu-truong', 'Hiệu trưởng', 'MANAGER')

  const person = async (
    name: string,
    role: string,
    profile?: { departmentId?: string | null; positionId?: string | null }
  ) => {
    const a = await createActor(app, prisma, { role: role as never, fullName: name })
    if (profile) {
      await prisma.staffProfile.create({
        data: {
          userId: a.user.id,
          departmentId: profile.departmentId ?? null,
          positionId: profile.positionId ?? null
        }
      })
    }
    return a
  }
  const gv1 = await person('GV Một', 'TEACHER', { departmentId: t1.id, positionId: posGv.id })
  const gv2 = await person('GV Hai', 'TEACHER', { departmentId: t2.id, positionId: posGv.id })
  const leadA = await person('Trưởng tổ A', 'TEACHER', {
    departmentId: t1.id,
    positionId: posGv.id
  })
  const leadB = await person('Trưởng tổ B', 'TEACHER', {
    departmentId: t2.id,
    positionId: posGv.id
  })
  const vp1 = await person('PHT Một', 'VICE_PRINCIPAL', { positionId: posPht.id })
  const vp2 = await person('PHT Hai', 'VICE_PRINCIPAL', { positionId: posPht.id })
  const ht = await person('Hiệu trưởng', 'PRINCIPAL', { positionId: posHt.id })
  const admin = await person('Quản trị', 'ADMIN')
  const student = await createActor(app, prisma, { role: 'STUDENT' })
  const guard = await person('Bảo vệ', 'GUARD')
  const plain = await person('GV chưa hồ sơ', 'TEACHER')
  await prisma.department.update({
    where: { id: t1.id },
    data: { leadId: leadA.user.id, overseerId: vp1.user.id }
  })
  await prisma.department.update({ where: { id: t2.id }, data: { leadId: leadB.user.id } })
  return {
    t1,
    t2,
    posGv,
    posPht,
    posHt,
    gv1,
    gv2,
    leadA,
    leadB,
    vp1,
    vp2,
    ht,
    admin,
    student,
    guard,
    plain
  }
}

/** Đăng ký push cho mọi người, trả hàm lấy danh sách người đã nhận. */
export async function trackPush(
  prisma: PrismaClient,
  push: FakePush,
  actors: Record<string, Actor | unknown>
) {
  const byEndpoint = new Map<string, string>()
  for (const [k, a] of Object.entries(actors)) {
    const user = (a as Actor)?.user
    if (!user?.id) continue
    const sub = await createPushSubscription(prisma, user.id)
    byEndpoint.set(sub.endpoint, k)
  }
  return {
    reset: () => (push.sent = []),
    received: (type?: string) =>
      push.sent
        .filter((s) => !type || s.message.tag.startsWith(type))
        .map((s) => ({ who: byEndpoint.get(s.endpoint)!, msg: s.message }))
  }
}

export const task = (over: Record<string, unknown> = {}) => ({
  workItemId: null,
  name: 'Dạy học',
  unit: 'tiết',
  coefficient: 1,
  assigned: 96,
  note: null,
  ...over
})

export async function assign(
  api: TestApi,
  userId: string,
  tasks: unknown[],
  o: { month?: string; baseRevision?: number | null; excludedReason?: string | null } = {}
) {
  return api.put('/staff-eval/assignments', {
    month: o.month ?? MONTH,
    members: [
      {
        userId,
        baseRevision: o.baseRevision ?? null,
        excludedReason: o.excludedReason ?? null,
        tasks
      }
    ]
  })
}

/** Ví dụ giáo viên của trường: giao 96, xong 90, CL quy đổi 86,5 (ví dụ gốc 76/12/3/0 cộng ra 91 > 90 nên dùng 86/0/0/2), TĐ 78/6/0/0 → TC2 62,95. */
export const TC2_RESULT = {
  done: 90,
  q100: 86,
  q75: 0,
  q50: 0,
  q25: 2,
  p100: 78,
  p75: 6,
  p50: 0,
  p25: 0
}

export function criteria(scale: 'max' | 'mid' = 'max') {
  return COMMON_CRITERIA.map((c) => {
    const level = scale === 'max' ? 1 : 3
    return { key: c.key, level, score: c.levels[level - 1]!.max }
  })
}

export function selfBody(
  ev: { revision: number; tasks: { id: string; status: string }[] },
  o: {
    result?: Record<string, number>
    criteria?: { key: string; level: number; score: number }[]
    orgPct?: 50 | 100 | null
    unityPct?: 50 | 100 | null
  } = {}
) {
  return {
    baseRevision: ev.revision,
    criteria: o.criteria ?? criteria(),
    tasks: ev.tasks
      .filter((t) => t.status === 'ASSIGNED')
      .map((t) => ({ taskId: t.id, evidenceUrl: null, ...(o.result ?? TC2_RESULT) })),
    orgPct: o.orgPct ?? null,
    unityPct: o.unityPct ?? null,
    strengths: 'Tốt',
    weaknesses: ''
  }
}

export function reviewBody(
  ev: { revision: number; tasks: { id: string; status: string }[] },
  o: {
    result?: Record<string, number>
    criteria?: { key: string; level: number; score: number }[]
    changeReason?: string | null
    comment?: string
    orgPct?: 50 | 100 | null
    unityPct?: 50 | 100 | null
    forcedFailReason?: string | null
  } = {}
) {
  const { strengths: _s, weaknesses: _w, ...rest } = selfBody(ev, o)
  void _s
  void _w
  return {
    ...rest,
    comment: o.comment ?? '',
    changeReason: o.changeReason ?? null,
    forcedFailReason: o.forcedFailReason ?? null
  }
}

/** Giao việc cho `userId` bằng `by`, rồi trả phiếu (đọc lại bằng chính người đó hoặc người xem). */
export async function assignAndGet(
  by: TestApi,
  who: TestApi,
  userId: string,
  tasks: unknown[] = [task()]
) {
  const r = await assign(by, userId, tasks)
  if (r.statusCode !== 200) throw new Error(`assign: ${r.statusCode} ${r.body}`)
  const mine = (await who.get(`/staff-eval/mine?month=${MONTH}`)).json()
  return mine.evaluation as {
    id: string
    revision: number
    status: string
    tasks: { id: string; status: string }[]
    stages: Record<string, { totals: Record<string, number | null> }>
  }
}

export const evUrl = (id: string, tail = '') => `/staff-eval/evaluations/${id}${tail}`

/** assignRevision hiện tại của người được giao việc (đọc bằng `api` của người giao). */
export async function aRev(api: TestApi, userId: string, month = MONTH): Promise<number | null> {
  const r = (await api.get(`/staff-eval/assignments?month=${month}`)).json() as {
    members: { userId: string; revision: number | null }[]
  }
  return r.members.find((m) => m.userId === userId)?.revision ?? null
}
