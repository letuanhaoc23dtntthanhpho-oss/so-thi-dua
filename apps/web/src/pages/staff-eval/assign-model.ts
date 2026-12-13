import type { StaffEvalAssignInput, StaffEvalAssignmentsDto, WorkItemDto } from '@sotd/shared'
import { r2 } from './draft'
import { suggestedQty } from './CatalogPicker'

export type ServerMember = StaffEvalAssignmentsDto['members'][number]

export interface LocalTask {
  uid: string
  /** Có ⇒ dòng đã lưu, giữ cùng kết quả đã khai. */
  id?: string
  workItemId: string | null
  section: string
  name: string
  unit: string
  coefficient: number
  assigned: number
  note: string | null
  /** Ô số đang có chữ chưa hợp lệ. */
  bad?: string[]
}
export interface MemberState {
  tasks: LocalTask[]
  excludedReason: string | null
  /** assignRevision lúc bắt đầu sửa người này (không đổi khi tải lại người khác). */
  baseRevision: number | null
}

let seq = 0
export const uid = () => `t${++seq}`

export const fromServer = (m: ServerMember): MemberState => ({
  excludedReason: m.excludedReason,
  baseRevision: m.revision,
  tasks: m.tasks
    .filter((t) => t.status === 'ASSIGNED')
    .map((t) => ({
      uid: t.id,
      id: t.id,
      workItemId: t.workItemId,
      section: t.section,
      name: t.name,
      unit: t.unit,
      coefficient: t.coefficient,
      assigned: t.assigned,
      note: t.note
    }))
})

/** Chép danh sách việc sang người khác / tháng khác: bỏ `id` để máy chủ tạo dòng mới. */
export const copyTasks = (tasks: readonly LocalTask[]): LocalTask[] =>
  tasks.map(({ id: _id, ...t }) => ({ ...t, uid: uid() }))

export const convertedTotal = (tasks: readonly LocalTask[]) =>
  r2(tasks.reduce((s, t) => s + t.assigned * t.coefficient, 0))

export function fromCatalog(items: readonly WorkItemDto[], teamQuantities: boolean): LocalTask[] {
  return items.map((i) => ({
    uid: uid(),
    workItemId: i.id,
    section: i.section,
    name: i.name,
    unit: i.unit,
    coefficient: i.coefficient,
    assigned: suggestedQty(i, teamQuantities),
    note: null
  }))
}

export const freeTask = (): LocalTask => ({
  uid: uid(),
  workItemId: null,
  section: 'Nhiệm vụ khác',
  name: '',
  unit: '',
  coefficient: 1,
  assigned: 1,
  note: null
})

/** Lỗi nhập của một người (khóa lưu). */
export function memberError(s: MemberState): string | null {
  if (s.excludedReason !== null && s.excludedReason.trim() === '')
    return 'Cần ghi lý do không đánh giá'
  if (s.excludedReason !== null) return null
  for (const t of s.tasks) {
    if (t.bad?.length) return `Việc "${t.name}": số nhập chưa hợp lệ`
    if (t.name.trim() === '' || t.unit.trim() === '') return 'Việc tự do cần có tên và đơn vị'
    if (!(t.assigned > 0)) return `Việc "${t.name}" chưa nhập số lượng`
    if (!(t.coefficient > 0)) return `Việc "${t.name}" cần hệ số lớn hơn 0`
  }
  return null
}

export const same = (a: MemberState, b: MemberState) =>
  JSON.stringify(strip(a)) === JSON.stringify(strip(b))
const strip = (s: MemberState) => ({
  e: s.excludedReason,
  t: s.tasks.map(({ uid: _u, ...t }) => t)
})

export function toAssignInput(
  month: string,
  entries: { member: ServerMember; state: MemberState }[]
): StaffEvalAssignInput {
  return {
    month,
    members: entries.map(({ member, state }) => ({
      userId: member.userId,
      baseRevision: state.baseRevision,
      excludedReason: state.excludedReason === null ? null : state.excludedReason.trim(),
      tasks: state.tasks.map((t) => ({
        ...(t.id ? { id: t.id } : {}),
        workItemId: t.workItemId,
        name: t.name.trim(),
        unit: t.unit.trim(),
        coefficient: t.coefficient,
        assigned: t.assigned,
        note: t.note
      }))
    }))
  }
}
