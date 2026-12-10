import { z } from 'zod'
import type { Capabilities } from './permissions'

/** Nhập Excel theo màn (D-90): mỗi loại một file mẫu, một quyền. */
export const IMPORT_KINDS = [
  'classes',
  'departments',
  'members',
  'rooms',
  'areas',
  'criteria',
  'redFlags',
  'disciplineTeachers'
] as const
export type ImportKind = (typeof IMPORT_KINDS)[number]
export const importKindSchema = z.enum(IMPORT_KINDS)

/** Tối đa số dòng dữ liệu trong một file nhập. */
export const IMPORT_MAX_ROWS = 2000

/** Quyền cần có để nhập từng loại (API kiểm lại trong handler). */
export const IMPORT_KIND_CAP: Record<ImportKind, keyof Capabilities> = {
  classes: 'manageOrg',
  departments: 'manageOrg',
  members: 'manageDepartment',
  rooms: 'managePlaces',
  areas: 'managePlaces',
  criteria: 'manageCriteria',
  redFlags: 'manageRedFlags',
  disciplineTeachers: 'manageDisciplineTeachers'
}

/** Tên màn (tiếng Việt) dùng trong thông báo "File không đúng mẫu màn X". */
export const IMPORT_KIND_LABEL: Record<ImportKind, string> = {
  classes: 'Lớp',
  departments: 'Tổ',
  members: 'Thành viên Tổ',
  rooms: 'Phòng',
  areas: 'Khu vực',
  criteria: 'Tiêu chí',
  redFlags: 'Cờ đỏ',
  disciplineTeachers: 'Giáo viên nề nếp'
}

export type ImportRowIssue = { row: number; message: string }
export type ImportPreviewDto = {
  /** Số dòng dữ liệu (đã bỏ dòng trống). */
  total: number
  create: number
  update: number
  errors: ImportRowIssue[]
  warnings: ImportRowIssue[]
}
export type ImportCommitDto = { create: number; update: number }
