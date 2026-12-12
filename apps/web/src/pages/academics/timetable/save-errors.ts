import type { DaySession, TimetableClashDto } from '@sotd/shared'
import { ApiError } from '../../../api/client'
import { clashCellKey, clashMessagesOf } from './clash'
import { weekLabel } from './week'

export type SaveFailure = {
  /** 409 (lịch đã bị người khác sửa) hoặc 404 (lớp đã bị xóa): cần tải lại. */
  conflict: boolean
  /** Ô bị máy chủ từ chối (khóa `clashCellKey`) ⇒ thông báo. */
  marks: Map<string, string>
  message: string
}

type CellRef = { classId?: string; dayOfWeek: number; session: DaySession; period: number }

/** Đọc lỗi lưu TKB từ máy chủ ra danh sách ô cần tô đỏ. */
export function readSaveFailure(
  e: unknown,
  ctx: {
    defaultClassId?: string
    nameOfClass: (id: string) => string
    nameOfTeacher: (id: string) => string
  }
): SaveFailure {
  const marks = new Map<string, string>()
  if (!(e instanceof ApiError)) return { conflict: false, marks, message: 'Đã có lỗi xảy ra' }
  if (e.status === 409 && e.code === 'timetable_conflict') {
    return { conflict: true, marks, message: 'Lịch đã bị người khác sửa, hãy tải lại' }
  }
  if (e.status === 404) {
    const id = (e.details as { classId?: string } | undefined)?.classId
    if (id) {
      const name = ctx.nameOfClass(id)
      return {
        conflict: true,
        marks,
        message: `Lớp ${name ? name + ' ' : ''}đã bị xóa hoặc không còn tồn tại, hãy tải lại`
      }
    }
  }
  if (e.code === 'teacher_clash' && Array.isArray(e.details)) {
    const all = e.details as TimetableClashDto[]
    for (const group of [all.filter((c) => !c.week), all.filter((c) => c.week)]) {
      const week = group[0]?.week
      for (const [k, v] of clashMessagesOf(group, ctx.nameOfClass, ctx.nameOfTeacher))
        marks.set(k, week ? `(${weekLabel(week)}) ${v}` : v)
    }
  }
  if (e.code === 'invalid_teacher') {
    const cells = (e.details as { cells?: CellRef[] } | undefined)?.cells ?? []
    for (const c of cells) {
      const id = c.classId ?? ctx.defaultClassId
      if (id)
        marks.set(clashCellKey(id, c.dayOfWeek, c.session, c.period), 'Giáo viên không hợp lệ')
    }
  }
  return { conflict: false, marks, message: e.message }
}
