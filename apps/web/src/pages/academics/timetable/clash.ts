import { findTeacherClashes, type DaySession, type TeacherClash } from '@sotd/shared'

export const clashCellKey = (classId: string, day: number, session: DaySession, period: number) =>
  `${classId}|${day}|${session}|${period}`

/** Kiểm tra trùng GV ⇒ thông báo theo từng ô liên quan (khóa `clashCellKey`). */
export function clashMessages(
  classes: Parameters<typeof findTeacherClashes>[0],
  nameOfClass: (id: string) => string,
  nameOfTeacher: (id: string) => string
): Map<string, string> {
  return clashMessagesOf(findTeacherClashes(classes), nameOfClass, nameOfTeacher)
}

export function clashMessagesOf(
  clashes: readonly TeacherClash[],
  nameOfClass: (id: string) => string,
  nameOfTeacher: (id: string) => string
): Map<string, string> {
  const out = new Map<string, string>()
  for (const c of clashes) {
    for (const id of c.classIds) {
      const others = c.classIds.filter((x) => x !== id).map(nameOfClass)
      out.set(
        clashCellKey(id, c.dayOfWeek, c.session, c.period),
        `Thầy/cô ${nameOfTeacher(c.teacherId)} đã có tiết ở lớp ${others.join(', ')}`
      )
    }
  }
  return out
}
