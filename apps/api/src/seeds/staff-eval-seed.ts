import type { PrismaClient } from '../lib/prisma'
import { STAFF_EVAL_CATALOG, STAFF_EVAL_DEPARTMENT_NAMES } from './staff-eval-catalog'

export type StaffEvalSeedResult = {
  departments: number
  positions: number
  workItems: number
}

/**
 * Nạp tổ, vị trí việc làm và danh mục công việc quy đổi (D-125). Chạy lại được nhiều lần:
 * - Tổ: tạo nếu chưa có tổ cùng tên (kể cả tổ đã xóa mềm: không khôi phục).
 * - Vị trí: tạo theo `key` nếu chưa có (kể cả đã xóa); không sửa vị trí đã có.
 * - Việc: chỉ nạp cho vị trí chưa có việc nào (kể cả đã xóa), để không ghi đè việc đã sửa
 *   hay làm sống lại việc đã xóa.
 * Trả về số bản ghi đã tạo mới.
 */
export async function seedStaffEvalCatalog(prisma: PrismaClient): Promise<StaffEvalSeedResult> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('seed:staff-eval-catalog'))`
      const result: StaffEvalSeedResult = { departments: 0, positions: 0, workItems: 0 }

      for (const [i, name] of STAFF_EVAL_DEPARTMENT_NAMES.entries()) {
        const found = await tx.department.findFirst({ where: { name }, select: { id: true } })
        if (found) continue
        await tx.department.create({ data: { name, sortOrder: i } })
        result.departments++
      }

      for (const [i, pos] of STAFF_EVAL_CATALOG.entries()) {
        let position = await tx.jobPosition.findUnique({
          where: { key: pos.key },
          select: { id: true }
        })
        if (!position) {
          position = await tx.jobPosition.create({
            data: {
              key: pos.key,
              name: pos.name,
              formula: pos.formula,
              quotaGroup: pos.quotaGroup,
              teamQuantities: pos.teamQuantities,
              sortOrder: i
            },
            select: { id: true }
          })
          result.positions++
        }
        if (pos.items.length === 0) continue
        const existing = await tx.workItem.count({ where: { positionId: position.id } })
        if (existing > 0) continue
        await tx.workItem.createMany({
          data: pos.items.map((it, j) => ({
            positionId: position.id,
            section: it.section,
            sortOrder: j,
            name: it.name,
            description: it.description,
            unit: it.unit,
            annualQty: it.annualQty,
            complexity: it.complexity,
            coefficient: it.coefficient,
            note: it.note
          }))
        })
        result.workItems += pos.items.length
      }
      return result
    },
    { timeout: 60_000, maxWait: 10_000 }
  )
}
