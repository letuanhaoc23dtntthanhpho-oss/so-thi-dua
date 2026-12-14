import {
  APPEAL_REPLY_DAYS,
  COMMON_CRITERIA,
  addMonths,
  averageOf,
  computeStaffEvalTotals,
  monthsOf,
  quarterOf,
  staffEvalRank,
  suggestedMonthly,
  vnMonthKey,
  workingDaysDeadline,
  type StaffEvalRank,
  type StaffEvalStageData,
  type SummaryMonth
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
  /** Dòng xếp loại quý trước đã chốt. */
  summaries: number
  appeals: number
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
  // Các tháng trước trong quý hiện tại và cả quý trước: phiếu đã duyệt, điểm rải để thử xếp loại quý/năm.
  const thisQuarter = quarterOf(thisMonth)
  const prevQuarter = quarterOf(addMonths(monthsOf(thisQuarter)[0]!, -1))
  const olderMonths = [
    ...monthsOf(prevQuarter),
    ...monthsOf(thisQuarter).filter((m) => m < lastMonth)
  ]
  /** Điểm cuối (FINAL) từng người theo tháng, dùng để chốt quý trước. */
  const finalTotals = new Map<string, Map<string, number | null>>()
  const setFinal = (userId: string, month: string, total: number | null): void => {
    const m = finalTotals.get(userId) ?? new Map<string, number | null>()
    m.set(month, total)
    finalTotals.set(userId, m)
  }
  let evaluations = 0
  let tasks = 0

  for (const [i, p] of o.people.entries()) {
    const position = pos(p.position)
    if (!position) continue
    const department = p.department ? dep(p.department) : undefined
    const items = position.workItems.slice(0, 3)
    for (const month of [...olderMonths, lastMonth, thisMonth]) {
      const older = olderMonths.indexOf(month)
      const status: Status =
        month === thisMonth
          ? 'DRAFT'
          : older >= 0
            ? 'APPROVED'
            : STATUS_CYCLE[i % STATUS_CYCLE.length]!
      // Một người nghỉ cả một tháng của quý trước: không đánh giá, không tính vào trung bình.
      const excludedReason =
        older >= 0 && i === 2 && month === olderMonths[1] ? 'Nghỉ ốm dài ngày' : null
      const withResults = month !== thisMonth && status !== 'DRAFT' && excludedReason === null
      // Điểm rải khoảng 65–97 giữa người và tháng (null: giữ cách tính cũ của tháng liền trước).
      const spread = older >= 0 ? (i * 7 + older * 3) % 11 : null
      const monthEnd = new Date(`${addMonths(month, 1)}-05T05:00:00.000Z`)
      const ev = await prisma.staffEvaluation.create({
        data: {
          userId: p.id,
          month,
          status,
          excludedReason,
          revision: withResults ? 3 : 1,
          fullName: p.fullName,
          departmentId: department?.id ?? null,
          departmentName: department?.name ?? null,
          positionId: position.id,
          positionName: position.name,
          formula: position.formula,
          strengths: withResults ? 'Hoàn thành đúng hạn các việc được giao.' : '',
          weaknesses: withResults ? 'Cần chủ động hơn trong phối hợp.' : '',
          submittedAt: withResults
            ? older >= 0
              ? new Date(monthEnd.getTime() - 3 * 86_400_000)
              : new Date(o.now.getTime() - 7 * 86_400_000)
            : null,
          approvedAt:
            withResults && status === 'APPROVED'
              ? older >= 0
                ? monthEnd
                : new Date(o.now.getTime() - 3 * 86_400_000)
              : null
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
      if (!withResults) {
        if (older >= 0) setFinal(p.id, month, null)
        continue
      }

      const selfData: StaffEvalStageData = {
        criteria: COMMON_CRITERIA.map((c, ci) => {
          const level =
            spread === null
              ? ci === 2 && i % 2 === 0
                ? 2
                : 1
              : Math.min(
                  4,
                  1 + Math.floor(((spread + ci) % 7) / 3) + (spread > 8 && ci < 4 ? 1 : 0)
                )
          return { key: c.key, level, score: c.levels[level - 1]!.min }
        }),
        tasks: created.map((t, k) => {
          const assigned = t.assigned.toNumber()
          const fraction = spread === null ? 1 : 1 - (spread % 6) * 0.07
          const done =
            spread === null
              ? k === 0 && assigned > 1
                ? assigned - 1
                : assigned
              : Math.max(1, Math.round(assigned * fraction))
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
        savedAt:
          older >= 0
            ? new Date(monthEnd.getTime() - 3 * 86_400_000)
            : new Date(o.now.getTime() - 6 * 86_400_000)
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
        if (status === 'APPROVED') {
          rows.push(stage('FINAL', teamData, 'Hiệu trưởng', 'Đồng ý.'))
          if (older >= 0) setFinal(p.id, month, totalsOf(teamData).total)
        }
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

  // Quý trước chốt một phần: người ở vị trí chẵn (không kể Hiệu trưởng) có mức đã chốt.
  const prevMonths = monthsOf(prevQuarter)
  const candidates = o.people
    .filter((p) => p.position !== 'hieu_truong')
    .map((p) => {
      const months: SummaryMonth[] = prevMonths.map((month) => {
        const total = finalTotals.get(p.id)?.get(month) ?? null
        return {
          month,
          state: total !== null ? 'APPROVED' : 'EXCLUDED',
          total,
          rank: total !== null ? staffEvalRank(total) : null
        }
      })
      return { p, months, ...averageOf(months.map((m) => m.total)) }
    })
    .filter((r) => r.average !== null)
  const decidedAt = new Date(o.now.getTime() - 3 * 86_400_000)
  let seenExcellent = false
  let summaries = 0
  const decided: { id: string; userId: string; fullName: string; dept: string | null }[] = []
  for (const r of candidates.filter((_, i) => i % 2 === 0)) {
    let rank: StaffEvalRank = staffEvalRank(r.average!)
    let reason: string | null = null
    if (rank === 'EXCELLENT') {
      // Chỉ tiêu: một người xuất sắc, những người cùng mức còn lại hạ xuống tốt.
      if (seenExcellent) {
        rank = 'GOOD'
        reason = 'Hết chỉ tiêu xuất sắc'
      }
      seenExcellent = true
    }
    const department = r.p.department ? dep(r.p.department) : undefined
    const position = pos(r.p.position)
    const row = await prisma.staffEvalSummary.create({
      data: {
        userId: r.p.id,
        periodKey: prevQuarter,
        fullName: r.p.fullName,
        departmentId: department?.id ?? null,
        departmentName: department?.name ?? null,
        positionName: position?.name ?? null,
        quotaGroup: position?.quotaGroup ?? 'Khác',
        finalRank: rank,
        finalReason: reason,
        average: r.average,
        monthCount: r.count,
        months: r.months as unknown as Prisma.InputJsonValue,
        decidedByName: 'Hiệu trưởng',
        decidedAt,
        events: {
          create: {
            actorName: 'Hiệu trưởng',
            action: 'decided',
            note: reason ? `${rank}: ${reason}` : rank,
            at: decidedAt
          }
        }
      }
    })
    summaries++
    decided.push({
      id: row.id,
      userId: r.p.id,
      fullName: r.p.fullName,
      dept: department?.name ?? null
    })
  }
  // Một kiến nghị đang chờ trả lời về kết quả quý trước.
  let appeals = 0
  const target = decided[1] ?? decided[0]
  if (target) {
    const createdAt = new Date(o.now.getTime() - 86_400_000)
    await prisma.staffEvalAppeal.create({
      data: {
        summaryId: target.id,
        userId: target.userId,
        fullName: target.fullName,
        departmentName: target.dept,
        content: 'Tháng nghỉ ốm của tôi đã có giấy xác nhận, đề nghị xem lại điểm trung bình quý.',
        status: 'OPEN',
        createdAt,
        dueAt: workingDaysDeadline(createdAt, APPEAL_REPLY_DAYS)
      }
    })
    appeals++
  }
  return { profiles: o.people.length, evaluations, tasks, summaries, appeals }
}
