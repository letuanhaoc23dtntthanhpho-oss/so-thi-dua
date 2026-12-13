import {
  COMMON_CRITERIA,
  addMonths,
  computeStaffEvalTotals,
  suggestedMonthly,
  vnMonthKey,
  type StaffEvalStageData
} from '@sotd/shared'
import type { Prisma } from '../generated/prisma/client.js'
import type { PrismaClient } from '../lib/prisma'
import { seedStaffEvalCatalog } from './staff-eval-seed'

export type DemoStaffPerson = {
  id: string
  fullName: string
  /** Tên tổ trong danh mục; null: không thuộc tổ (Hiệu trưởng, Phó hiệu trưởng). */
  department: string | null
  /** `key` của vị trí việc làm trong danh mục. */
  position: string
}

export type StaffEvalDemoSummary = {
  profiles: number
  evaluations: number
  tasks: number
}

const STATUS_CYCLE = ['APPROVED', 'REVIEWED', 'SUBMITTED', 'DRAFT'] as const
type Status = (typeof STATUS_CYCLE)[number]

/**
 * Dữ liệu mẫu đánh giá nhân sự (D-125): nạp danh mục, gán tổ và vị trí, tổ trưởng, PHT phụ trách,
 * phiếu tháng trước ở đủ 4 trạng thái và việc đã giao cho tháng này.
 */
export async function seedStaffEvalDemo(
  prisma: PrismaClient,
  o: {
    people: DemoStaffPerson[]
    /** Tên tổ → id tổ trưởng. */
    leads: Record<string, string>
    overseerId: string
    now: Date
  }
): Promise<StaffEvalDemoSummary> {
  await seedStaffEvalCatalog(prisma)
  const departments = await prisma.department.findMany({ where: { deletedAt: null } })
  const positions = await prisma.jobPosition.findMany({
    where: { deletedAt: null },
    include: { workItems: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } } }
  })
  const dep = (name: string) => departments.find((d) => d.name === name)
  const pos = (key: string) => positions.find((p) => p.key === key)

  for (const d of departments) {
    await prisma.department.update({
      where: { id: d.id },
      data: { leadId: o.leads[d.name] ?? null, overseerId: o.overseerId }
    })
  }
  await prisma.staffProfile.createMany({
    data: o.people.map((p) => ({
      userId: p.id,
      departmentId: p.department ? (dep(p.department)?.id ?? null) : null,
      positionId: pos(p.position)?.id ?? null
    })),
    skipDuplicates: true
  })

  const thisMonth = vnMonthKey(o.now)
  const lastMonth = addMonths(thisMonth, -1)
  let evaluations = 0
  let tasks = 0

  for (const [i, p] of o.people.entries()) {
    const position = pos(p.position)
    if (!position) continue
    const department = p.department ? dep(p.department) : undefined
    const items = position.workItems.slice(0, 3)
    for (const month of [lastMonth, thisMonth]) {
      const status: Status = month === thisMonth ? 'DRAFT' : STATUS_CYCLE[i % STATUS_CYCLE.length]!
      const withResults = month === lastMonth && status !== 'DRAFT'
      const ev = await prisma.staffEvaluation.create({
        data: {
          userId: p.id,
          month,
          status,
          revision: withResults ? 3 : 1,
          fullName: p.fullName,
          departmentId: department?.id ?? null,
          departmentName: department?.name ?? null,
          positionId: position.id,
          positionName: position.name,
          formula: position.formula,
          strengths: withResults ? 'Hoàn thành đúng hạn các việc được giao.' : '',
          weaknesses: withResults ? 'Cần chủ động hơn trong phối hợp.' : '',
          submittedAt: withResults ? new Date(o.now.getTime() - 7 * 86_400_000) : null,
          approvedAt: status === 'APPROVED' ? new Date(o.now.getTime() - 3 * 86_400_000) : null
        }
      })
      evaluations++
      const created = []
      for (const [k, it] of items.entries()) {
        const assigned = position.teamQuantities
          ? 5 + k
          : Math.max(1, suggestedMonthly(it.annualQty.toNumber()))
        created.push(
          await prisma.staffEvalTask.create({
            data: {
              evaluationId: ev.id,
              workItemId: it.id,
              section: it.section,
              name: it.name,
              unit: it.unit,
              coefficient: it.coefficient,
              assigned,
              sortOrder: k
            }
          })
        )
        tasks++
      }
      await prisma.staffEvalEvent.create({
        data: {
          evaluationId: ev.id,
          actorName: 'Hệ thống (dữ liệu mẫu)',
          action: 'assigned',
          at: new Date(o.now.getTime() - 20 * 86_400_000)
        }
      })
      if (!withResults) continue

      const selfData: StaffEvalStageData = {
        criteria: COMMON_CRITERIA.map((c, ci) => {
          const level = ci === 2 && i % 2 === 0 ? 2 : 1
          return { key: c.key, level, score: c.levels[level - 1]!.min }
        }),
        tasks: created.map((t, k) => {
          const assigned = t.assigned.toNumber()
          const done = k === 0 && assigned > 1 ? assigned - 1 : assigned
          const slip = k === 0 && done > 1 ? 1 : 0
          return {
            taskId: t.id,
            done,
            q100: done - slip,
            q75: slip,
            q50: 0,
            q25: 0,
            p100: done,
            p75: 0,
            p50: 0,
            p25: 0,
            evidenceUrl: null
          }
        }),
        orgPct: position.formula === 'MANAGER' ? 100 : null,
        unityPct: position.formula === 'MANAGER' ? 100 : null
      }
      const taskInputs = created.map((t) => ({
        id: t.id,
        coefficient: t.coefficient.toNumber(),
        assigned: t.assigned.toNumber()
      }))
      const totalsOf = (data: StaffEvalStageData) =>
        computeStaffEvalTotals({
          formula: position.formula,
          data,
          tasks: taskInputs,
          d: position.formula === 'MANAGER' ? 100 : null
        })
      const stage = (
        key: 'SELF' | 'TEAM' | 'FINAL',
        data: StaffEvalStageData,
        by: string,
        comment = '',
        changeReason: string | null = null
      ) => ({
        evaluationId: ev.id,
        stage: key,
        data: data as unknown as Prisma.InputJsonValue,
        totals: totalsOf(data) as unknown as Prisma.InputJsonValue,
        comment,
        changeReason,
        savedByName: by,
        savedAt: new Date(o.now.getTime() - 6 * 86_400_000)
      })
      const rows = [stage('SELF', selfData, p.fullName)]
      if (status === 'REVIEWED' || status === 'APPROVED') {
        const teamData: StaffEvalStageData = {
          ...selfData,
          criteria: selfData.criteria.map((c) =>
            c.key === 'I.1' ? { key: c.key, level: 2, score: c.score - 1 } : c
          )
        }
        rows.push(
          stage(
            'TEAM',
            teamData,
            'Tổ đánh giá',
            'Đồng ý với phần lớn kết quả tự chấm.',
            'Điều chỉnh theo biên bản họp tổ'
          )
        )
        if (status === 'APPROVED') rows.push(stage('FINAL', teamData, 'Hiệu trưởng', 'Đồng ý.'))
      }
      await prisma.staffEvalStage.createMany({ data: rows })
      await prisma.staffEvalEvent.create({
        data: {
          evaluationId: ev.id,
          actorId: p.id,
          actorName: p.fullName,
          action: 'submitted',
          at: new Date(o.now.getTime() - 6 * 86_400_000)
        }
      })
    }
  }
  return { profiles: o.people.length, evaluations, tasks }
}
